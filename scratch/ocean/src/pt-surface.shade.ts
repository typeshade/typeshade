"use typeshade";

import { V } from "./frame.shade.ts";
import { terrainSample } from "./terrain.shade.ts";
import { waveFactor, shoreLevel } from "./shore.shade.ts";
import { R } from "./pt-ref.shade.ts";
import { inMap, mapSample } from "./pt-map.shade.ts";

declare const disp: texture_2d_array<f32>;
declare const slope: texture_2d_array<f32>;
declare const smp: sampler;

class Wave {
  offset: vec3;
  stretch: vec3;
  gradient: vec2;
}

export class Surf {
  height: f32;
  normal: vec3;
}

function wave(g: vec2): Wave {
  let offset = vec3(0, 0, 0);
  let stretch = vec3(0, 0, 0);
  let gradient = vec2(0, 0);
  for (let c: u32 = 0; c < 3; c++) {
    const uv = g / V.cascades[c].length;
    const s = textureSampleLevel(disp, smp, uv, c, 0);
    const t = textureSampleLevel(slope, smp, uv, c, 0);
    offset += s.xyz;
    stretch += vec3(t.z, t.w, s.w);
    gradient += t.xy;
  }
  return { offset, stretch, gradient };
}

function amplitudeAt(g: vec2): f32 {
  return select(waveFactor(-terrainSample(g).x), 1.0, R.open > 0.5);
}

function levelAt(g: vec2): f32 {
  const t = terrainSample(g);
  return select(shoreLevel(g, max(-t.z, 0)), 0.0, R.open > 0.5);
}

export function groundOf(x: vec2): vec2 {
  let g = x;
  for (let i = 0; i < 2; i++) {
    const w = wave(g);
    const a = amplitudeAt(g);
    const r = g + a * w.offset.xz - x;
    const jxx = 1 + a * w.stretch.x;
    const jzz = 1 + a * w.stretch.y;
    const jxz = a * w.stretch.z;
    const det = max(jxx * jzz - jxz * jxz, 0.25);
    g -= vec2(jzz * r.x - jxz * r.y, jxx * r.y - jxz * r.x) / det;
  }
  return g;
}

export function residualAt(x: vec2): f32 {
  const g = groundOf(x);
  return distance(g + amplitudeAt(g) * wave(g).offset.xz, x);
}

export function cascadeSurface(x: vec2): Surf {
  if (R.flat > 0.5) {
    return { height: 0, normal: vec3(0, 1, 0) };
  }
  const g = groundOf(x);
  const w = wave(g);
  const a = amplitudeAt(g);
  const st = w.stretch * a;
  const ls = w.gradient * a;
  const area = max((1 + st.x) * (1 + st.y) - st.z * st.z, 0.25);
  const slopes = vec2((1 + st.y) * ls.x - st.z * ls.y, (1 + st.x) * ls.y - st.z * ls.x) / area;
  return { height: a * w.offset.y + levelAt(g), normal: normalize(vec3(-slopes.x, 1, -slopes.y)) };
}

export function surfaceAt(x: vec2): Surf {
  if (R.useMap > 0.5 && R.flat < 0.5 && inMap(x)) {
    const m = mapSample(x);
    return { height: m.x, normal: normalize(vec3(-m.y, 1, -m.z)) };
  }
  return cascadeSurface(x);
}

export function surfaceHeight(x: vec2): f32 {
  if (R.useMap > 0.5 && R.flat < 0.5 && inMap(x)) {
    return mapSample(x).x;
  }
  return cascadeSurface(x).height;
}
