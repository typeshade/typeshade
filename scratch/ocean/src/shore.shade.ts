"use typeshade";

import { V } from "./frame.shade.ts";
import { terrainTex } from "./terrain.shade.ts";

const TAU: f32 = 6.28318530717959;
const GRAVITY: f32 = 9.81;

declare const wetPrev: texture_2d<f32>;
declare const wetNext: texture_storage_2d<"rgba16float", "write">;

function alongshorePhase(p: vec2): f32 {
  return 1.7 * sin(p.x / 47 + 1.3 * sin(p.y / 61)) + 1.1 * sin(p.y / 38 + 0.6);
}

function table(depth: f32): vec2 {
  const x = sqrt(clamp(depth / V.shoalDepth, 0, 1)) * 31;
  const i = u32(min(floor(x), 30));
  const f = x - f32(i);
  return vec2(mix(V.shoal[i], V.shoal[i + 1], f), mix(V.breaking[i], V.breaking[i + 1], f));
}

export function waveFactor(depth: f32): f32 {
  return table(depth).x;
}

export function surfBreaking(depth: f32): f32 {
  return table(depth).y * step(0.02, depth);
}

export function surfFactor(offshore: f32): f32 {
  return clamp(1 - offshore / V.surfWidth, 0, 1);
}

export function shoreLevel(p: vec2, offshore: f32): f32 {
  const travel = (1.5 * offshore ** (2.0 / 3.0)) / sqrt(GRAVITY * V.deanA);
  const theta = (TAU * (V.time + travel)) / V.swashPeriod + alongshorePhase(p);
  const shape = (sin(theta) + 0.25 * sin(2 * theta + 1.2)) / 1.12;
  return (V.setup + 0.5 * V.swash * shape) * surfFactor(offshore);
}

@compute([8, 8, 1])
export function wetStep(gid: builtin<"global_invocation_id">): void {
  const at = gid.xy + vec2u(V.tile);
  const t = textureLoad(terrainTex, at, 0);
  const p = ((vec2(f32(at.x), f32(at.y)) + 0.5) / V.terrainGrid - 0.5) * V.terrainSize;
  const level = shoreLevel(p, max(-t.z, 0));
  const prev = textureLoad(wetPrev, at, 0);
  const damp = max(level, prev.x - V.dampRate * V.dt);
  const film = max(level, prev.y - V.filmRate * V.dt);
  textureStore(wetNext, at, vec4(damp, film, level, 0));
}

@compute([8, 8, 1])
export function wetInit(gid: builtin<"global_invocation_id">): void {
  const top = V.setup + 0.5 * V.swash;
  textureStore(wetNext, gid.xy + vec2u(V.tile), vec4(top, -10, 0, 0));
}
