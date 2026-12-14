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

// AgX display transform of Troy Sobotka, as three.js writes it (`AgXToneMapping` in
// src/renderers/shaders/ShaderChunk/tonemapping_pars_fragment.glsl.js, after Filament pull
// request 7236). The sigmoid polynomial is the one three.js takes from B. Wrensch, "Minimal AgX
// Implementation". Input and output are linear sRGB. One part of an AgX "look" is applied: a
// saturation of AGX_SATURATION about the luma, between the sigmoid and the outset.
const AGX_SATURATION: f32 = 1.2;

function agxContrast(x: vec3): vec3 {
  const x2 = x * x;
  const x4 = x2 * x2;
  return x4 * x2 * 15.5 - x4 * x * 40.14 + x4 * 31.96 - x2 * x * 6.868 + x2 * 0.4298 + x * 0.1191 - vec3(0.00232);
}

export function tonemap(c: vec3): vec3 {
  const toRec2020 = mat3x3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.088), vec3(0.0433, 0.0113, 0.8956));
  const toSrgb = mat3x3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
  const inset = mat3x3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
  const outset = mat3x3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
  const minEv = -12.47393;
  const maxEv = 4.026069;
  const scene = inset * (toRec2020 * c);
  const encoded = clamp((log2(max(scene, vec3(1e-10))) - vec3(minEv)) / (maxEv - minEv), vec3(0), vec3(1));
  const sigmoid = agxContrast(encoded);
  const gray = vec3(dot(sigmoid, vec3(0.2126, 0.7152, 0.0722)));
  const curved = outset * (gray + (sigmoid - gray) * AGX_SATURATION);
  const linear = toSrgb * max(curved, vec3(0)) ** vec3(2.2);
  return srgb(clamp(linear, vec3(0), vec3(1)));
}

export function display(radiance: vec3, exposure: f32): vec3 {
  return tonemap((radiance / O.white) * exposure);
}
