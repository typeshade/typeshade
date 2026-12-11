"use typeshade";

// The resolve of the present path: one full-screen pass from the linear HDR frame to the screen.
// The alpha of the frame holds the distance from the camera, which reprojects the history.
// P.mode: 0 tone mapping only, 1 FXAA, 2 temporal anti-aliasing, 3 plain accumulation (the
// jittered supersample that the other modes are scored against).
//
// Temporal part after B. Karis, "High Quality Temporal Supersampling" (SIGGRAPH 2014): jitter,
// reprojection by the closest depth of the 3 x 3 neighbourhood, a clamp of the history to the
// colour box of that neighbourhood in YCoCg, and a weight by luminance against fireflies. The
// spatial part is the short five-tap form of T. Lottes, "FXAA" (NVIDIA, 2009). Both are written
// from memory; neither text was read again for this part.

import { O, display } from "./optics.shade.ts";

export class Post {
  invViewProj: mat4;
  viewProj0: mat4;
  prevViewProj0: mat4;
  camera: vec3;
  mode: f32;
  screen: vec2;
  blend: f32;
  exposure: f32;
  near: f32;
  // Weights of the three columns and rows of the neighbourhood for this frame's jitter.
  across: vec3;
  filter: f32;
  down: vec3;
}

export declare const P: uniform<Post>;
declare const current: texture_2d<f32>;
declare const history: texture_2d<f32>;
declare const linearSmp: sampler;

interface PostOut {
  screen: vec4;
  history: vec4;
}

@vertex
export function postVs(vi: builtin<"vertex_index">): vec4 {
  return vec4(f32(vi & 1) * 4 - 1, f32(vi >> 1) * 4 - 1, 0, 1);
}

function luma(c: vec3): f32 {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

function compress(radiance: vec3): vec3 {
  const x = (radiance / O.white) * P.exposure;
  return x / (1 + luma(x));
}

function expand(y: vec3): vec3 {
  const x = y / max(1 - luma(y), 1e-4);
  return (x * O.white) / P.exposure;
}

function toYCoCg(c: vec3): vec3 {
  return vec3(0.25 * c.x + 0.5 * c.y + 0.25 * c.z, 0.5 * c.x - 0.5 * c.z, -0.25 * c.x + 0.5 * c.y - 0.25 * c.z);
}

function fromYCoCg(c: vec3): vec3 {
  return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z);
}

function shown(uv: vec2): vec3 {
  return display(textureSampleLevel(current, linearSmp, uv, 0).rgb, P.exposure);
}

function gray(c: vec3): f32 {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

function fxaa(uv: vec2): vec3 {
  const texel = vec2(1, 1) / P.screen;
  const middle = shown(uv);
  const nw = gray(shown(uv + vec2(-texel.x, -texel.y)));
  const ne = gray(shown(uv + vec2(texel.x, -texel.y)));
  const sw = gray(shown(uv + vec2(-texel.x, texel.y)));
  const se = gray(shown(uv + vec2(texel.x, texel.y)));
  const m = gray(middle);
  const low = min(m, min(min(nw, ne), min(sw, se)));
  const high = max(m, max(max(nw, ne), max(sw, se)));
  const edge = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
  const reduce = max((nw + ne + sw + se) * 0.03125, 0.0078125);
  const scale = 1 / (min(abs(edge.x), abs(edge.y)) + reduce);
  const dir = clamp(edge * scale, vec2(-8, -8), vec2(8, 8)) * texel;
  const inner = (shown(uv + dir * (1.0 / 3.0 - 0.5)) + shown(uv + dir * (2.0 / 3.0 - 0.5))) * 0.5;
  const outer = inner * 0.5 + (shown(uv - dir * 0.5) + shown(uv + dir * 0.5)) * 0.25;
  const l = gray(outer);
  return select(outer, inner, l < low || l > high);
}

function temporal(px: vec2i, uv: vec2): vec3 {
  const limit = vec2i(P.screen) - vec2i(1, 1);
  let low = vec3(1e9, 1e9, 1e9);
  let high = vec3(-1e9, -1e9, -1e9);
  let nearest = 1e9;
  let sum = vec3(0, 0, 0);
  let squares = vec3(0, 0, 0);
  let centred = vec3(0, 0, 0);
  let share = 0.0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const t = textureLoad(current, clamp(px + vec2i(i, j), vec2i(0, 0), limit), 0);
      const c = toYCoCg(compress(t.rgb));
      low = min(low, c);
      high = max(high, c);
      sum += c;
      squares += c * c;
      const gauss = P.across[i + 1] * P.down[j + 1];
      centred += c * gauss;
      share += gauss;
      nearest = min(nearest, t.a);
    }
  }
  const here = textureLoad(current, px, 0).rgb;
  const ndc = vec2(uv.x * 2 - 1, 1 - uv.y * 2);
  const a = P.invViewProj * vec4(ndc.x, ndc.y, 0, 1);
  const b = P.invViewProj * vec4(ndc.x, ndc.y, 1, 1);
  const world = P.camera + normalize(b.xyz / b.w - a.xyz / a.w) * nearest;
  const now = P.viewProj0 * vec4(world, 1);
  const before = P.prevViewProj0 * vec4(world, 1);
  const move = (before.xy / before.w - now.xy / now.w) * vec2(0.5, -0.5);
  const past = uv + move;
  const old = toYCoCg(compress(textureSampleLevel(history, linearSmp, past, 0).rgb));
  // The box is the colour range of the neighbourhood, cut to one standard deviation about its mean
  // (M. Salvi, "An excursion in temporal supersampling", GDC 2016; from memory).
  const mean = sum / 9;
  const spread = sqrt(max(squares / 9 - mean * mean, vec3(0, 0, 0)));
  const kept = clamp(old, max(low, mean - spread), min(high, mean + spread));
  const outside = past.x < 0 || past.x > 1 || past.y < 0 || past.y > 1 || before.w <= 0;
  // Near water moves many pixels per frame and the resolve has no wave motion, so it keeps less
  // history there. Far water and the land, where the edges alias, keep P.blend.
  const moving = mix(P.near, P.blend, smoothstep(20, 400, nearest));
  const weight = select(max(P.blend, moving), 1.0, outside);
  // Where the new frame has a large weight, its one jittered sample moves the picture from frame to
  // frame. There the frame is rebuilt at the pixel centre from the nine samples around it, with a
  // Gaussian by their distance to it (Karis 2014, who fits a Blackman-Harris window with 2.29; from
  // memory). Far water and the land keep the one sample, which the long history averages.
  const rebuild = select(0.0, smoothstep(P.blend, 0.5, weight), P.filter > 0);
  const fresh = mix(toYCoCg(compress(here)), centred / max(share, 1e-6), rebuild);
  return expand(fromYCoCg(mix(kept, fresh, weight)));
}

@fragment
export function postFs(p: builtin<"position">): PostOut {
  const px = vec2i(p.xy);
  const uv = p.xy / P.screen;
  let linear = textureLoad(current, px, 0).rgb;
  if (P.mode == 2) {
    linear = temporal(px, uv);
  }
  if (P.mode == 3) {
    linear = mix(textureLoad(history, px, 0).rgb, linear, P.blend);
  }
  let screen = display(linear, P.exposure);
  if (P.mode == 1) {
    screen = fxaa(uv);
  }
  return { screen: vec4(screen, 1), history: vec4(linear, 1) };
}
