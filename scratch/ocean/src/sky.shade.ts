"use typeshade";

const PI: f32 = 3.14159265358979;

export class Atmosphere {
  rayleigh: vec3;
  rayleighHeight: f32;
  ozone: vec3;
  mieHeight: f32;
  solar: vec3;
  mieScattering: f32;
  sunDir: vec3;
  mieExtinction: f32;
  mieG: f32;
  bottom: f32;
  top: f32;
  sunCosRadius: f32;
  sunSolidAngle: f32;
  observer: f32;
  haze: f32;
  tile: vec2;
}

export declare const A: uniform<Atmosphere>;
export declare const skyTex: texture_2d<f32>;
export declare const skySmp: sampler;
declare const skyOut: texture_storage_2d<"rgba16float", "write">;
declare const sunOut: storage<array<vec4>, "read_write">;

function density(p: vec3): vec3 {
  const h = length(p) - A.bottom;
  return vec3(exp(-h / A.rayleighHeight), exp(-h / A.mieHeight), max(1 - abs(h - 25000) / 15000, 0));
}

function sphereExit(p: vec3, d: vec3, radius: f32): f32 {
  const b = dot(p, d);
  const c = dot(p, p) - radius * radius;
  return -b + sqrt(max(b * b - c, 0));
}

function hitsGround(p: vec3, d: vec3): bool {
  const b = dot(p, d);
  const c = dot(p, p) - A.bottom * A.bottom;
  return b < 0 && b * b - c > 0;
}

function opticalDepth(p: vec3, d: vec3, steps: i32): vec3 {
  const reach = sphereExit(p, d, A.top);
  const step = reach / f32(steps);
  let sum = vec3(0, 0, 0);
  for (let i = 0; i < steps; i++) {
    sum += density(p + d * ((f32(i) + 0.5) * step));
  }
  return sum * step;
}

function extinction(depth: vec3): vec3 {
  return exp(-(A.rayleigh * depth.x + vec3(A.mieExtinction) * depth.y + A.ozone * depth.z));
}

function rayleighPhase(mu: f32): f32 {
  return (3 / (16 * PI)) * (1 + mu * mu);
}

function miePhase(mu: f32): f32 {
  const g = A.mieG;
  return ((3 / (8 * PI)) * (1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * (1 + g * g - 2 * g * mu) ** 1.5);
}

function scattered(dir: vec3): vec3 {
  const eye = vec3(0, A.bottom + A.observer, 0);
  const reach = sphereExit(eye, dir, A.top);
  const steps = 24;
  const mu = dot(dir, A.sunDir);
  let depth = vec3(0, 0, 0);
  let sumR = vec3(0, 0, 0);
  let sumM = vec3(0, 0, 0);
  let travelled = 0.0;
  for (let i = 0; i < steps; i++) {
    const a = reach * (f32(i) / f32(steps)) ** 2;
    const b = reach * (f32(i + 1) / f32(steps)) ** 2;
    const step = b - a;
    const p = eye + dir * (0.5 * (a + b));
    const here = density(p);
    depth += here * (0.5 * step);
    const lit = select(1.0, 0.0, hitsGround(p, A.sunDir));
    const through = extinction(depth + opticalDepth(p, A.sunDir, 8)) * lit;
    sumR += through * (here.x * step);
    sumM += through * (here.y * step);
    depth += here * (0.5 * step);
    travelled = b;
  }
  return A.solar * (A.rayleigh * sumR * rayleighPhase(mu) + vec3(A.mieScattering) * sumM * miePhase(mu));
}

function directionOf(uv: vec2): vec3 {
  const azimuth = uv.x * 2 * PI;
  const elevation = uv.y * uv.y * 0.5 * PI;
  return vec3(cos(elevation) * cos(azimuth), sin(elevation), cos(elevation) * sin(azimuth));
}

@compute([8, 8, 1])
export function skyBake(gid: builtin<"global_invocation_id">): void {
  const size = vec2(textureDimensions(skyOut));
  const at = gid.xy + vec2u(A.tile);
  const uv = vec2(f32(at.x) / size.x, f32(at.y) / (size.y - 1));
  textureStore(skyOut, at, vec4(scattered(directionOf(uv)), 1));
}

export function sunTransmittance(): vec3 {
  const eye = vec3(0, A.bottom + A.observer, 0);
  return extinction(opticalDepth(eye, A.sunDir, 48)) * select(1.0, 0.0, hitsGround(eye, A.sunDir));
}

@compute([1, 1, 1])
export function sunProbe(): void {
  sunOut[0] = vec4(sunTransmittance(), 1);
}

export function skyRadiance(dir: vec3): vec3 {
  const size = vec2(textureDimensions(skyTex));
  const elevation = asin(clamp(dir.y, 0, 1));
  const u = atan2(dir.z, dir.x) / (2 * PI);
  const v = sqrt(elevation / (0.5 * PI));
  return textureSampleLevel(skyTex, skySmp, vec2(u, (v * (size.y - 1) + 0.5) / size.y), 0).rgb;
}

export function sunDisc(dir: vec3, sunIrradiance: vec3): vec3 {
  return (sunIrradiance / A.sunSolidAngle) * smoothstep(A.sunCosRadius - 2e-6, A.sunCosRadius + 2e-6, dot(dir, A.sunDir));
}

// Extinction along the view ray and the light that the air adds, which tends to the sky at the
// horizon of the same azimuth. A.haze is the extra grey extinction of the marine boundary layer,
// 1/m; the baked sky does not have it.
export function aerial(radiance: vec3, viewDirection: vec3, range: f32): vec3 {
  const through = exp(-(A.rayleigh + vec3(A.mieExtinction + A.haze)) * range);
  const flat = normalize(vec3(viewDirection.x, 0.015, viewDirection.z));
  return radiance * through + skyRadiance(flat) * (vec3(1, 1, 1) - through);
}
