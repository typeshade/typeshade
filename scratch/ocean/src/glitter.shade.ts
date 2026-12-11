"use typeshade";

// Reflection of sun and sky by the waves that a pixel does not resolve, after Bruneton, Neyret
// and Holzschuch 2010, "Real-time Realistic Ocean Lighting using Seamless Transitions from
// Geometry to BRDF". The unresolved slopes are a Gaussian of variance (upwind, crosswind) around
// the resolved normal. REPORT.md section 16 lists each equation and where it was read.

import { skyRadiance } from "./sky.shade.ts";
import { fresnel } from "./optics.shade.ts";

const PI: f32 = 3.14159265358979;

export class SlopeFrame {
  normal: vec3;
  along: vec3;
  across: vec3;
  variance: vec2;
}

export function slopeFrame(normal: vec3, windAngle: f32, mss: f32, upwindShare: f32): SlopeFrame {
  const wind = vec3(cos(windAngle), 0, sin(windAngle));
  const along = normalize(wind - normal * dot(wind, normal));
  const across = cross(normal, along);
  const variance = max(vec2(mss * upwindShare, mss * (1 - upwindShare)), vec2(2e-5, 2e-5));
  return { normal, along, across, variance };
}

export function directionVariance(f: SlopeFrame, d: vec3): f32 {
  const x = dot(d, f.along);
  const y = dot(d, f.across);
  return (x * x * f.variance.x + y * y * f.variance.y + 1e-9 * f.variance.x) / (x * x + y * y + 1e-9);
}

function erfcPositive(x: f32): f32 {
  return (2 * exp(-x * x)) / (2.319 * x + sqrt(4 + 1.52 * x * x));
}

function smithLambda(cosine: f32, variance: f32): f32 {
  const c = clamp(cosine, 1e-3, 0.9999);
  const a = c / sqrt((1 - c * c) * 2 * variance);
  return max((exp(-a * a) - a * sqrt(PI) * erfcPositive(a)) / (2 * a * sqrt(PI)), 0);
}

// The share of the rays from a point of the surface that leave without meeting another wave: the
// height-dependent masking of Smith 1967, G1 = C(h)^Lambda, with C the share of the surface below
// the point (Heitz 2014, "Understanding the Masking-Shadowing Function"; both from memory).
// `height` is over the mean level in standard deviations of the surface height.
export function skyEscape(height: f32, elevation: f32, variance: f32): f32 {
  const tail = 0.5 * erfcPositive(abs(height) * 0.70710678);
  const below = select(tail, 1 - tail, height >= 0);
  return max(below, 1e-4) ** smithLambda(elevation, variance);
}

// What a ray that meets another wave sees: that face reflects it higher into the sky and passes
// the light of the water. The face has the mean slope of the faces that are steeper than the ray.
// `up` is the reflected direction, `inside` the radiance in the water (REPORT.md section 24).
export function nextWave(up: vec3, variance: f32, inside: vec3, index: f32): vec3 {
  const flat = max(length(up.xz), 1e-4);
  const deviation = sqrt(max(variance, 1e-6));
  const least = up.y / flat / deviation;
  const steep = deviation * (0.3989423 * exp(-0.5 * least * least)) / max(0.5 * erfcPositive(least * 0.70710678), 1e-6);
  const face = atan(max(steep, up.y / flat));
  const rise = atan(up.y / flat);
  const again = min(2 * face - rise, 1.5);
  const reflected = fresnel(clamp(sin(face - rise), 0.02, 1), index);
  const to = up.xz / flat * cos(again);
  return skyRadiance(vec3(to.x, sin(again), to.y)) * reflected + inside * ((1 - reflected) / (index * index));
}

export function sunGlitter(f: SlopeFrame, toEye: vec3, sun: vec3, index: f32): f32 {
  const h = normalize(sun + toEye);
  const hz = max(dot(h, f.normal), 0.05);
  const sx = dot(h, f.along) / hz;
  const sy = dot(h, f.across) / hz;
  const density = exp(-0.5 * ((sx * sx) / f.variance.x + (sy * sy) / f.variance.y)) / (2 * PI * sqrt(f.variance.x * f.variance.y));
  const cosView = max(dot(toEye, f.normal), 0.01);
  const cosSun = dot(sun, f.normal);
  const masking = 1 + smithLambda(cosView, directionVariance(f, toEye)) + smithLambda(cosSun, directionVariance(f, sun));
  return (fresnel(dot(h, toEye), index) * density * step(0, cosSun)) / (4 * hz * hz * hz * hz * cosView * masking);
}

export function meanFresnel(cosView: f32, sigma: f32, index: f32): f32 {
  const r0 = ((index - 1) / (index + 1)) * ((index - 1) / (index + 1));
  const rise = max(1 - clamp(cosView, 0, 1), 1e-4) ** (5 * exp(-2.69 * sigma));
  return r0 + ((1 - r0) * rise) / (1 + 22.7 * sigma ** 1.5);
}

// Mean sky radiance over the facets that the eye sees, over the slope Gaussian: five nodes, the
// centre and one pair on each axis at sqrt(3) deviations, which give the second and fourth moment of
// each axis as the 3 x 3 Gauss-Hermite rule does (REPORT.md section 21). Each node is weighted by
// the area it shows to the eye.
export function meanSky(f: SlopeFrame, toEye: vec3): vec3 {
  const deviation = sqrt(f.variance);
  const mirror = reflect(-toEye, f.normal);
  let sum = vec3(0, 0, 0);
  let total = 0.0;
  for (let k = 0; k < 5; k++) {
    // 0 is the centre; 1 and 2 are the pair along the wind, 3 and 4 the pair across it.
    const side = select(-1.7320508, 1.7320508, (k & 1) == 1);
    const slope = vec2(select(0.0, side, k == 1 || k == 2), select(0.0, side, k > 2)) * deviation;
    const facet = normalize(f.normal + f.along * slope.x + f.across * slope.y);
    const seen = max(dot(facet, toEye), 0) / max(dot(facet, f.normal), 0.05);
    const weight = select(1.0 / 6.0, 1.0 / 3.0, k == 0) * seen;
    const r = reflect(-toEye, facet);
    sum += skyRadiance(vec3(r.x, abs(r.y), r.z)) * weight;
    total += weight;
  }
  const fallback = skyRadiance(vec3(mirror.x, abs(mirror.y), mirror.z));
  return select(fallback, sum / max(total, 1e-6), total > 1e-6);
}
