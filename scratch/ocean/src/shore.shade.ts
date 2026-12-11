"use typeshade";

import { V } from "./frame.shade.ts";
import { terrainTex, terrainSample } from "./terrain.shade.ts";
import { wnoise, hash32, unitOf } from "./noise.shade.ts";

const PI: f32 = 3.14159265358979;
const GRAVITY: f32 = 9.81;
// Breaking where the wave height reaches this share of the depth (McCowan 1894).
const BREAKER_INDEX: f32 = 0.78;
// Height of a broken bore over the depth. Artistic; the saturated surf zone of Thornton and Guza
// 1983 has Hrms = 0.42 h.
const BORE_INDEX: f32 = 0.55;
// Foam time scales, s: the dense stage is artistic; the decay is Monahan and O'Muircheartaigh 1980.
const SURF_ACTIVE: f32 = 0.6;
const SURF_RESIDUAL: f32 = 3.53;
// Speed at which the foam pattern of the surf zone is carried shoreward, m/s. Artistic.
const FOAM_ADVANCE: f32 = 0.6;
// The carried distance returns to zero once per wave. Over this share of the period after that, the
// pattern fades from the place where it was to the place where it starts again. Artistic.
const FOAM_FADE: f32 = 0.1;
// Share of the swash cycle that runs up the beach; the rest drains back. Artistic.
const UPRUSH: f32 = 0.35;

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

// Travel time of a long wave from the shore to a point `offshore` metres out: the integral of
// dx / sqrt(g h) over the Dean profile h = A x^(2/3). Waves slow as the water gets shallow, and a
// line of one phase follows the shore, which stands for refraction.
function travelTime(offshore: f32): f32 {
  return (1.5 * offshore ** (2.0 / 3.0)) / sqrt(GRAVITY * V.deanA);
}

// Wave number in time at a point: a crest passes where it is a whole number.
function surfPhase(p: vec2, offshore: f32): f32 {
  return (V.time + travelTime(offshore)) / (0.5 * V.swashPeriod) + 0.07 * alongshorePhase(p);
}

// Height of wave k over Hrms: a Rayleigh draw (Longuet-Higgins 1952).
function waveSize(k: i32): f32 {
  const u = unitOf(hash32(u32(k) * 0x9e3779b1 + 0x5851f42d));
  return clamp(sqrt(-log(u)), 0.45, 1.75);
}

// The swash: x is the level of the water against the still sea, y the share of the cycle since
// this wave reached the shore. Run-up and setup are of Stockdon et al. 2006; each wave runs up as
// far as its size says, fast up and slow back.
export function swashState(p: vec2, offshore: f32): vec2 {
  const theta = surfPhase(p, offshore);
  const k = i32(floor(theta));
  const u = theta - floor(theta);
  const x = select((u - UPRUSH) / (1 - UPRUSH), 1 - u / UPRUSH, u < UPRUSH);
  const run = 1 - x * x;
  const reach = clamp(1 - offshore / (0.3 * V.surfWidth), 0, 1);
  // An average wave rises to setup + swash / 2; the largest to about the 2% run-up of Stockdon.
  const level = V.setup * surfFactor(offshore) + V.swash * (run * clamp(0.45 + 0.6 * waveSize(k), 0.65, 1.1) - 0.5) * reach;
  return vec2(level, u);
}

export function shoreLevel(p: vec2, offshore: f32): f32 {
  return swashState(p, offshore).x;
}

export class Surf {
  height: f32;
  slope: vec2;
  active: f32;
  residual: f32;
  weight: f32;
  crest: f32;
  shift: vec2;
  // `fade` runs from 0 to 1 after `shift` returns to zero; `shift + carried` is the shift before that.
  fade: f32;
  carried: vec2;
  // The profile of the wave at this point, for the ray that crosses it (water.shade.ts): the
  // phase from the crest, the height, the widths of the front and back face in phase, the metres
  // per phase and the direction to the open sea.
  phase: f32;
  amplitude: f32;
  widths: vec2;
  run: f32;
  seaward: vec2;
}

// Height of wave k at a point, offshore of any breaking: it also changes along the crest, so that a
// crest breaks in one place before another.
function waveHeight(k: i32, p: vec2): f32 {
  const seed = vec2(f32(k % 97) * 5.17, f32(k % 89) * 1.93);
  const along = 1 + 0.5 * wnoise(p / 29 + seed) + 0.3 * wnoise(p / 8.5 + seed.yx);
  return (V.hs / 1.41421356) * waveSize(k) * along;
}

// Shoaling in shallow water (Green's law, Ks = (g T^2 / (16 pi^2 h))^(1/4)), over the breaking height.
function breakerRatio(height: f32, depth: f32): f32 {
  const period = 0.5 * V.swashPeriod;
  const ks = clamp((GRAVITY * period * period / (16 * PI * PI * depth)) ** 0.25, 0.9, 1.8);
  return (height * ks) / (BREAKER_INDEX * depth);
}

// The waves of the surf zone, one by one. `t` is the terrain sample at p: x the bed height, z the
// signed distance to the shore.
export function surfWaves(p: vec2, t: vec4): Surf {
  const offshore = max(-t.z, 0);
  const depth = max(-t.x + V.setup * surfFactor(offshore), 0.05);
  const weight = (1 - smoothstep(0.75 * V.surfWidth, 1.3 * V.surfWidth, offshore)) * smoothstep(1.0, 10.0, offshore) * (1 - smoothstep(3.5, 6.0, depth)) * step(0.02, -t.x);
  if (weight <= 0) {
    return { height: 0, slope: vec2(0, 0), active: 0, residual: 0, weight: 0, crest: 0, shift: vec2(0, 0), fade: 1, carried: vec2(0, 0), phase: 0, amplitude: 0, widths: vec2(0, 0), run: 0, seaward: vec2(0, 0) };
  }
  const gx = terrainSample(p + vec2(6, 0)).z - terrainSample(p - vec2(6, 0)).z;
  const gz = terrainSample(p + vec2(0, 6)).z - terrainSample(p - vec2(0, 6)).z;
  const sea = -vec2(gx, gz) / max(length(vec2(gx, gz)), 1e-3);
  const period = 0.5 * V.swashPeriod;
  const theta = surfPhase(p, offshore) + 0.04 * wnoise(p / 17) + 0.025 * wnoise(p / 4.5);
  const k = i32(floor(theta + 0.5));
  // u < 0: the crest has not come yet (its front face); u > 0: it has passed.
  const u = theta - floor(theta + 0.5);
  const height = waveHeight(k, p);
  const ratio = breakerRatio(height, depth);
  const broken = smoothstep(0.95, 1.15, ratio);
  const amplitude = min(ratio * BREAKER_INDEX, mix(BREAKER_INDEX, BORE_INDEX, broken)) * depth;
  // The front face steepens towards breaking.
  const steep = smoothstep(0.75, 1.05, ratio);
  const front = mix(0.19, 0.06, steep);
  const back = mix(0.18, 0.24, steep);
  const width = select(back, front, u < 0);
  const shape = exp(-(u * u) / (width * width));
  const level = amplitude * (shape - 0.886 * (front + back));
  const rise = amplitude * shape * (-2 * u / (width * width)) / (period * sqrt(GRAVITY * max(depth, 0.2)));
  // The roller on the front face of a broken crest, and the foam that this and the wave
  // before it left behind.
  let dense = broken * exp(-(u * u) / (2.6 * front * front)) * f32(u < 0);
  let trace = dense;
  for (let j = 0; j < 2; j++) {
    const age = (u + f32(j)) * period;
    if (age >= 0) {
      let b = broken;
      if (j > 0) {
        // The older wave: its own size and the coarse change along its crest.
        const old = (V.hs / 1.41421356) * waveSize(k - j) * (1 + 0.5 * wnoise(p / 29 + vec2(f32((k - j) % 97) * 5.17, f32((k - j) % 89) * 1.93)));
        b = smoothstep(0.95, 1.15, breakerRatio(old, depth));
      }
      dense = max(dense, b * exp(-age / SURF_ACTIVE));
      trace = max(trace, 0.8 * b * exp(-age / SURF_RESIDUAL));
    }
  }
  const phase = theta - floor(theta);
  return {
    height: level * weight,
    slope: sea * clamp(rise, -0.7, 0.7) * weight,
    active: dense * weight,
    residual: trace * weight,
    weight: weight,
    crest: shape * weight * smoothstep(0.15, 0.6, amplitude),
    shift: sea * (FOAM_ADVANCE * period * phase) * weight,
    fade: smoothstep(0.0, FOAM_FADE, phase),
    carried: sea * (FOAM_ADVANCE * period) * weight,
    phase: u,
    amplitude: amplitude * weight,
    widths: vec2(front, back),
    run: period * sqrt(GRAVITY * max(depth, 0.2)),
    seaward: sea,
  };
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
