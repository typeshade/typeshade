"use typeshade";

const PI: f32 = 3.14159265358979;

export class Optics {
  attenuation: vec3;
  index: f32;
  scattering: vec3;
  particleG: f32;
  backscatter: vec3;
  subgridSlope: f32;
  particleScattering: vec3;
  foamAlbedo: f32;
  white: vec3;
  reflectanceFactor: f32;
  upwindShare: f32;
}

export declare const O: uniform<Optics>;

export function fresnel(cosI: f32, n: f32): f32 {
  const c = clamp(cosI, 0, 1);
  const sinT2 = (1 - c * c) / (n * n);
  const cosT = sqrt(max(1 - sinT2, 0));
  const rs = (c - n * cosT) / (c + n * cosT);
  const rp = (n * c - cosT) / (n * c + cosT);
  return 0.5 * (rs * rs + rp * rp);
}

export function schlick(cosI: f32, n: f32): f32 {
  const f0 = ((n - 1) / (n + 1)) ** 2;
  return f0 + (1 - f0) * (1 - clamp(cosI, 0, 1)) ** 5;
}

export function henyeyGreenstein(cosine: f32, g: f32): f32 {
  return (1 - g * g) / (4 * PI * (1 + g * g - 2 * g * cosine) ** 1.5);
}

export function waterPhase(cosine: f32): f32 {
  return (3 / (16 * PI)) * (1 + cosine * cosine);
}

export function transmittance(path: f32): vec3 {
  return exp(-O.attenuation * path);
}

export function scatterTowards(cosine: f32): vec3 {
  const molecular = O.scattering - O.particleScattering;
  return molecular * waterPhase(cosine) + O.particleScattering * henyeyGreenstein(cosine, O.particleG);
}

export function inScatter(cosine: f32, path: f32, viewDown: f32, sunDown: f32): vec3 {
  const rate = O.attenuation * (1 + max(viewDown, 0) / max(sunDown, 0.05));
  return (scatterTowards(cosine) * (vec3(1, 1, 1) - exp(-rate * path))) / rate;
}

export function deepReflectance(): vec3 {
  return (O.backscatter * O.reflectanceFactor) / max(O.attenuation - O.backscatter, vec3(1e-4, 1e-4, 1e-4));
}

export function glint(normalUp: f32, slope: vec2, viewUp: f32): f32 {
  const variance = max(O.subgridSlope, 1e-4);
  const density = exp(-dot(slope, slope) / variance) / (PI * variance);
  return density / (4 * max(viewUp, 0.02) * normalUp ** 4);
}

export function srgb(c: vec3): vec3 {
  const low = c * 12.92;
  const high = 1.055 * c ** vec3(1 / 2.4) - 0.055;
  return select(high, low, c <= vec3(0.0031308));
}

export function tonemap(c: vec3): vec3 {
  const a = c * (c * 2.51 + 0.03);
  const b = c * (c * 2.43 + 0.59) + 0.14;
  return srgb(clamp(a / b, vec3(0), vec3(1)));
}

export function display(radiance: vec3, exposure: f32): vec3 {
  return tonemap((radiance / O.white) * exposure);
}
