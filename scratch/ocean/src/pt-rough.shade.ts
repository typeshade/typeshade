"use typeshade";

// The waves below the three cascades, as a rough dielectric around the cascade normal. Their
// slopes are a Gaussian with the variances that the present path uses for them (O.subgridSlope,
// split by O.upwindShare). A facet is drawn from the normals that the incoming ray sees (the
// area a facet shows is linear in its slope, so one inverse CDF gives it exactly), and the
// outgoing direction carries the height-correlated Smith term G2 / G1. tools/roughcheck.ts
// checks the same functions on the CPU.

import { V } from "./frame.shade.ts";
import { O } from "./optics.shade.ts";
import { SlopeFrame, slopeFrame } from "./glitter.shade.ts";
import { Rng, nextUnit } from "./pt-rng.shade.ts";

const TAU: f32 = 6.28318530717959;

export class Facet {
  normal: vec3;
  lambda: f32;
  frame: SlopeFrame;
}

function erfcc(x: f32): f32 {
  const z = abs(x);
  const t = 1 / (1 + 0.5 * z);
  const y = t * exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return select(2 - y, y, x >= 0);
}

function density(x: f32): f32 {
  return exp(-0.5 * x * x) * 0.39894228040143;
}

function cumulative(x: f32): f32 {
  return 0.5 * erfcc(-x * 0.70710678118655);
}

export function smithAround(f: SlopeFrame, w: vec3): f32 {
  const deviation = sqrt(f.variance);
  const c = length(vec2(dot(w, f.along) * deviation.x, dot(w, f.across) * deviation.y));
  const h = max(abs(dot(w, f.normal)), 1e-3) / max(c, 1e-7);
  return max(density(h) / h - 0.5 * erfcc(h * 0.70710678118655), 0);
}

// `side` is the cascade normal on the side of `toViewer`.
export function seaFacet(side: vec3, toViewer: vec3, rng: Rng): Facet {
  const f = slopeFrame(side, V.windAngle, O.subgridSlope, O.upwindShare);
  const deviation = sqrt(f.variance);
  const vz = max(dot(toViewer, side), 1e-3);
  const a = vec2(dot(toViewer, f.along) * deviation.x, dot(toViewer, f.across) * deviation.y);
  const c = length(a);
  const u = select(vec2(1, 0), a / max(c, 1e-9), c > 1e-9);
  const h = vz / max(c, 1e-7);
  const target = nextUnit(rng) * (cumulative(h) + density(h) / h);
  let lo = -6.0;
  let hi = min(h, 6.0);
  for (let i = 0; i < 22; i++) {
    const mid = 0.5 * (lo + hi);
    const below = cumulative(mid) + density(mid) / h < target;
    lo = select(lo, mid, below);
    hi = select(mid, hi, below);
  }
  const t = 0.5 * (lo + hi);
  const r = sqrt(-2 * log(nextUnit(rng)));
  const across = r * cos(TAU * nextUnit(rng));
  const slope = deviation * vec2(u.x * t - u.y * across, u.y * t + u.x * across);
  const normal = normalize(side - f.along * slope.x - f.across * slope.y);
  return { normal, lambda: smithAround(f, toViewer), frame: f };
}

// Weight of the outgoing direction: 0 when it does not leave the cascade surface on the side
// that its event needs.
export function facetWeight(facet: Facet, out: vec3, reflected: bool): f32 {
  const side = dot(out, facet.frame.normal);
  const ok = select(side < 0, side > 0, reflected);
  const g = (1 + facet.lambda) / (1 + facet.lambda + smithAround(facet.frame, out));
  return select(0.0, g, ok);
}
