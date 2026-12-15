"use typeshade";

import { V } from "./frame.shade.ts";

export declare const terrainTex: texture_2d<f32>;
export declare const clampSmp: sampler;

export function terrainUv(p: vec2): vec2 {
  return p / V.terrainSize + 0.5;
}

export function terrainSample(p: vec2): vec4 {
  return textureSampleLevel(terrainTex, clampSmp, terrainUv(p), 0);
}

export function bedHeight(p: vec2): f32 {
  return terrainSample(p).x;
}

export function terrainNormal(p: vec2, e: f32): vec3 {
  const hx = bedHeight(p + vec2(e, 0)) - bedHeight(p - vec2(e, 0));
  const hz = bedHeight(p + vec2(0, e)) - bedHeight(p - vec2(0, e));
  return normalize(vec3(-hx, 2 * e, -hz));
}
