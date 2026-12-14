"use typeshade";

import { V } from "./frame.shade.ts";
import { O, waterPhase, henyeyGreenstein } from "./optics.shade.ts";
import { R } from "./pt-ref.shade.ts";
import { Rng, nextUnit } from "./pt-rng.shade.ts";

const PI: f32 = 3.14159265358979;
const TAU: f32 = 6.28318530717959;
const TT_ALPHA: f32 = 0.99483;
const TT_FORWARD: f32 = 0.93496;
const TT_BACK: f32 = -0.39491;

function particlePhase(cosine: f32): f32 {
  const twoTerm = TT_ALPHA * henyeyGreenstein(cosine, TT_FORWARD) + (1 - TT_ALPHA) * henyeyGreenstein(cosine, TT_BACK);
  return select(henyeyGreenstein(cosine, O.particleG), twoTerm, R.phaseMode > 0.5);
}

export function pick(v: vec3, i: u32): f32 {
  return select(select(v.z, v.y, i == 1), v.x, i == 0);
}

export function absorption(): vec3 {
  const consistent = max(O.attenuation - O.backscatter, vec3(1e-4, 1e-4, 1e-4));
  const beam = max(O.attenuation - O.scattering, vec3(0, 0, 0));
  return select(consistent, beam, R.rule > 0.5);
}

export function extinction(): vec3 {
  return absorption() + O.scattering;
}

export function phase(cosine: f32): vec3 {
  const molecular = O.scattering - O.particleScattering;
  const total = max(O.scattering, vec3(1e-9, 1e-9, 1e-9));
  return (molecular * waterPhase(cosine) + O.particleScattering * particlePhase(cosine)) / total;
}

function around(d: vec3, cosine: f32, azimuth: f32): vec3 {
  const s = select(-1.0, 1.0, d.z >= 0);
  const a = -1 / (s + d.z);
  const b = d.x * d.y * a;
  const t1 = vec3(1 + s * d.x * d.x * a, s * b, -s * d.x);
  const t2 = vec3(b, s + d.y * d.y * a, -d.y);
  const sine = sqrt(max(1 - cosine * cosine, 0));
  return normalize(d * cosine + (t1 * cos(azimuth) + t2 * sin(azimuth)) * sine);
}

export function samplePhase(d: vec3, hero: u32, rng: Rng): vec3 {
  const b = pick(O.scattering, hero);
  const bp = pick(O.particleScattering, hero);
  const molecularShare = (b - bp) / max(b, 1e-9);
  const u = nextUnit(rng);
  const v = nextUnit(rng);
  const w = nextUnit(rng);
  const h = 4 * v - 2;
  const root = sqrt(h * h + 1);
  const rayleigh = (root + h) ** (1.0 / 3.0) - (root - h) ** (1.0 / 3.0);
  const lobe = nextUnit(rng);
  const g = select(O.particleG, select(TT_FORWARD, TT_BACK, lobe >= TT_ALPHA), R.phaseMode > 0.5);
  const k = (1 - g * g) / (1 - g + 2 * g * v);
  const henyey = select(1 - 2 * v, (1 + g * g - k * k) / (2 * g), abs(g) > 1e-3);
  const cosine = select(henyey, clamp(rayleigh, -1, 1), u < molecularShare);
  return around(d, clamp(cosine, -1, 1), TAU * w);
}

export function sunAxis(): vec3 {
  const inside = refract(-V.sunDir, vec3(0, 1, 0), 1 / O.index);
  return -inside;
}

export function coneActive(): bool {
  return V.sunDir.y > 0.02 && R.sunScale > 0 && R.coneMix > 0;
}

export function coneMixture(): f32 {
  return select(0.0, R.coneMix, coneActive());
}

export function coneDensity(d: vec3): f32 {
  const c = cos(R.coneAngle);
  return select(0.0, 1 / (TAU * (1 - c)), dot(d, sunAxis()) >= c);
}

export function sampleCone(rng: Rng): vec3 {
  const c = cos(R.coneAngle);
  const cosine = 1 - nextUnit(rng) * (1 - c);
  return around(sunAxis(), cosine, TAU * nextUnit(rng));
}

export function cosineSample(n: vec3, rng: Rng): vec3 {
  const u = nextUnit(rng);
  return around(n, sqrt(max(1 - u, 0)), TAU * nextUnit(rng));
}
