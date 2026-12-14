"use typeshade";

// Light that crosses a wave: the water between the face that the eye sees and the back of the wave,
// as a slab (REPORT.md section 23). The medium is the one of the reference path tracer. Order 1 is
// in closed form with the true angle between the sun and the view; the orders 2 and up come from
// the table of tools/bake-scatter.ts.

import { O, waterPhase, henyeyGreenstein } from "./optics.shade.ts";
import { clampSmp } from "./terrain.shade.ts";

const TAU_MAX: f32 = 24.0;
const OMEGA_MAX: f32 = 0.99;
const MU_MIN: f32 = 0.1;
// The three values above are those of tools/bake-scatter.ts.
const TT_ALPHA: f32 = 0.99483;
const TT_FORWARD: f32 = 0.93496;
const TT_BACK: f32 = -0.39491;

declare const slabLut: texture_2d<f32>;

function mediumExtinction(): vec3 {
  return max(O.attenuation - O.backscatter, vec3(1e-4, 1e-4, 1e-4)) + O.scattering;
}

// Scattering coefficient times the phase function of the reference medium at the cosine.
function scatterInto(cosine: f32): vec3 {
  const particle = TT_ALPHA * henyeyGreenstein(cosine, TT_FORWARD) + (1 - TT_ALPHA) * henyeyGreenstein(cosine, TT_BACK);
  return (O.scattering - O.particleScattering) * waterPhase(cosine) + O.particleScattering * particle;
}

function multipleOf(tau: f32, omega: f32, muS: f32, muV: f32): f32 {
  const x = (0.5 + sqrt(clamp(tau / TAU_MAX, 0, 1)) * 31) / 32;
  const row = 0.5 + (1 - sqrt(1 - clamp(omega / OMEGA_MAX, 0, 1))) * 15;
  const s = clamp((muS - MU_MIN) / (1 - MU_MIN), 0, 1) * 3;
  const low = min(floor(s), 2.0);
  const a = textureSampleLevel(slabLut, clampSmp, vec2(x, (low * 16 + row) / 64), 0);
  const b = textureSampleLevel(slabLut, clampSmp, vec2(x, ((low + 1) * 16 + row) / 64), 0);
  const v = clamp((muV - MU_MIN) / (1 - MU_MIN), 0, 1) * 3;
  const weight = max(vec4(1) - abs(vec4(0, 1, 2, 3) - vec4(v)), vec4(0));
  return dot(mix(a, b, s - low), weight);
}

// Radiance in the water, just under the face towards the eye, for unit flux per unit area that
// enters the back face with the in-water cosine muS. `cosine` is between the two directions of
// travel, `thickness` is along the face normal, m.
export function slabThrough(thickness: f32, muS: f32, muV: f32, cosine: f32): vec3 {
  const c = mediumExtinction();
  const tau = c * thickness;
  const omega = O.scattering / c;
  const k = 1 / muS - 1 / muV;
  const inside = select((vec3(1) - exp(-k * tau)) / k, tau, abs(k) < 1e-3);
  const single = scatterInto(cosine) / c * exp(-tau / muV) * inside / (muS * muV);
  const multiple = vec3(multipleOf(tau.x, omega.x, muS, muV), multipleOf(tau.y, omega.y, muS, muV), multipleOf(tau.z, omega.z, muS, muV));
  return single + multiple;
}
