"use typeshade";

import { V, viewDir, unproject, gridCorner } from "./frame.shade.ts";
import { terrainSample, terrainTex, bedHeight, clampSmp } from "./terrain.shade.ts";
import { groundShade, slope, smp } from "./bed.shade.ts";
import { cellHash, hash32, unitOf, gnoise } from "./noise.shade.ts";
import { aerial } from "./sky.shade.ts";
import { shoreLevel, waveFactor, surfBreaking } from "./shore.shade.ts";
import { O, fresnel, inScatter, deepReflectance, transmittance, display } from "./optics.shade.ts";
import { slopeFrame, directionVariance, sunGlitter, meanFresnel, meanSky } from "./glitter.shade.ts";

const PI: f32 = 3.14159265358979;
const SURF_ACTIVE_DECAY: f32 = 0.6;
const SURF_RESIDUAL_DECAY: f32 = 3.53;
const SURF_DRIFT: f32 = 0.2;
// A pixel of grazing water is much longer along the view than across it. The slopes are read at
// ANISOTROPY taps along that long axis, so a cascade fades by the short side of the pixel and not
// by the long one (REPORT.md section 19.2).
const ANISOTROPY: i32 = 4;
// Ripples below the finest cascade. They are the finest cascade again, RIPPLE_SCALE times smaller
// and turned, and they take RIPPLE_SHARE of the sub-grid slope variance where a pixel resolves
// them, so the total slope variance stays that of Cox and Munk (REPORT.md section 19.2).
const RIPPLE_SCALE: f32 = 4.3;
const RIPPLE_SHARE: f32 = 0.55;
// Light through thin crests (REPORT.md section 19.3). CREST_PATH is the water that the light
// crosses, which gives the colour; CREST_GLOW is the share of the downward light that comes out.
const CREST_PATH: f32 = 5.0;
const CREST_GLOW: f32 = 0.05;

declare const disp: texture_2d_array<f32>;
declare const foam: texture_2d<f32>;
declare const surfHist: texture_2d<f32>;
declare const surfPrev: texture_2d<f32>;
declare const surfNext: texture_storage_2d<"rgba16float", "write">;
declare const sceneColor: texture_2d<f32>;
declare const sceneDepth: texture_2d<f32>;

interface WaterVarying {
  pos: builtin<"position">;
  ground: vec2;
  world: vec3;
  amplitude: f32;
}

function groundPoint(ndc: vec2): vec3 {
  const near = V.invViewProj * vec4(ndc.x, ndc.y, 0, 1);
  const far = V.invViewProj * vec4(ndc.x, ndc.y, 1, 1);
  const a = near.xyz / near.w;
  const b = far.xyz / far.w;
  const dir = b - a;
  const t = -a.y / min(dir.y, -1e-4);
  return a + dir * t;
}

function gridNdc(cell: vec2): vec2 {
  const uv = cell / V.grid;
  return vec2(uv.x * 2.6 - 1.3, mix(-2.2, V.horizon, uv.y));
}

function keep(c: u32, spacing: f32): f32 {
  const k = 1 - smoothstep(0.5 * V.cascades[c].shortWave, 0.5 * V.cascades[c].longWave, spacing);
  return max(k, V.fadeOff);
}

@vertex
export function vs(vi: builtin<"vertex_index">): WaterVarying {
  const cell = gridCorner(vi, u32(V.grid.x));
  const g = groundPoint(gridNdc(cell));
  const gu = groundPoint(gridNdc(cell + vec2(1, 0)));
  const gv = groundPoint(gridNdc(cell + vec2(0, 1)));
  const spacing = max(distance(g, gu), distance(g, gv));
  let offset = vec3(0, 0, 0);
  for (let c: u32 = 0; c < 3; c++) {
    const s = textureSampleLevel(disp, smp, g.xz / V.cascades[c].length, c, 0);
    offset += s.xyz * keep(c, spacing);
  }
  const t = terrainSample(g.xz);
  const a = waveFactor(-t.x);
  const world = vec3(g.x + offset.x * a, offset.y * a + shoreLevel(g.xz, max(-t.z, 0)), g.z + offset.z * a);
  return { pos: V.viewProj * vec4(world, 1), ground: g.xz, world, amplitude: a };
}

@vertex
export function screenVs(vi: builtin<"vertex_index">): vec4 {
  return vec4(f32(vi & 1) * 4 - 1, f32(vi >> 1) * 4 - 1, 1, 1);
}

@fragment
export function blitFs(p: builtin<"position">): vec4 {
  const px = vec2i(p.xy);
  const linear = textureLoad(sceneColor, px, 0).rgb;
  const depth = textureLoad(sceneDepth, px, 0).x;
  // V.debug 29 is the frame that post.shade.ts resolves: linear, with the distance in alpha.
  const range = select(distance(unproject(px, depth), V.camera), 60000.0, depth > 0.99999);
  return vec4(select(display(linear, V.exposure), linear, V.debug > 19.5), select(1.0, range, V.debug == 29));
}

function cellular(p: vec2): vec2 {
  const base = floor(p);
  const f = p - base;
  let nearest = 8.0;
  let second = 8.0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const h = cellHash(vec2i(base) + vec2i(i, j));
      const site = vec2(f32(i), f32(j)) + vec2(unitOf(h), unitOf(hash32(h ^ 0x68bc21eb)));
      const d = distance(site, f);
      second = select(second, select(d, nearest, d < nearest), d < second);
      nearest = min(nearest, d);
    }
  }
  return vec2(nearest, second);
}

// Fractal noise as a number that is near uniform in [0, 1], so that a threshold at 1 - s covers
// the share s of the surface. Octaves finer than the footprint drop out; y is the share of the
// variance that dropped, over which the cover goes to its mean.
function foamNoise(p: vec2, footprint: f32): vec2 {
  let sum = 0.0;
  let kept = 0.0;
  let size = 1.6;
  let amplitude = 0.5;
  for (let o = 0; o < 6; o++) {
    const see = 1 - smoothstep(0.25, 0.7, footprint / size);
    sum += amplitude * see * gnoise(p / size + vec2(f32(o) * 5.3, f32(o) * 2.9));
    kept += amplitude * amplitude * see * see;
    size *= 0.47;
    amplitude *= 0.68;
  }
  const total = 0.461;
  const gain = 9.5 * sqrt(total / max(kept, 0.002));
  return vec2(1 / (1 + exp(-gain * sum)), 1 - kept / total);
}

function foamPatch(p: vec2, share: f32, footprint: f32, soft: f32) : f32 {
  const n = foamNoise(p, footprint);
  const inside = smoothstep(1 - share - soft, 1 - share + soft, n.x) * clamp(share / max(soft, 1e-3), 0, 1);
  return mix(inside, share, n.y);
}

// Foam of two ages. Fresh foam is a dense patch with a ragged edge, drawn out along the crest.
// Old foam is thinner, drawn out downwind and full of holes. The share of the surface that each
// covers follows the simulated amount, so the mean cover does not change with the distance.
function foamCover(label: vec2, active: f32, residual: f32, footprint: f32): f32 {
  const share = clamp(max(active, residual), 0, 1);
  if (share < 0.003) {
    return 0;
  }
  const age = clamp(1 - active / max(residual, 1e-3), 0, 1);
  const wind = vec2(cos(V.windAngle), sin(V.windAngle));
  const plain = vec2(dot(label, wind), dot(label, vec2(-wind.y, wind.x)));
  const q = plain + 0.7 * vec2(gnoise(plain / 2.3), gnoise(plain / 2.3 + vec2(5.3, 1.9)));
  const fine = cellular(q / 0.09 + vec2(1.7, 5.1));
  const seeFine = 1 - smoothstep(0.2, 0.8, footprint / 0.09);
  const bubbles = mix(0.88, 0.76 + 0.24 * (1 - smoothstep(0.1, 0.6, fine.x)), seeFine);
  // The thickness of a patch changes too, so that it does not read as flat paint.
  const thick = 1 + 0.18 * gnoise(q / 0.37) * (1 - smoothstep(0.2, 0.8, footprint / 0.37));
  const fresh = min(foamPatch(q * vec2(1.5, 0.7), share, footprint, 0.04) * bubbles * thick, 1);
  const bent = q + 0.14 * vec2(gnoise(q / 0.23), gnoise(q / 0.23 + vec2(3.1, 8.7)));
  const cell = cellular(bent / 0.32 + vec2(7.3, 2.9));
  const seeCell = 1 - smoothstep(0.2, 0.8, footprint / 0.32);
  // How open the old foam is changes from place to place; the mean opacity stays near 0.6.
  const open = smoothstep(-0.35, 0.35, gnoise(q / 0.8 + vec2(2.2, 7.7)));
  const holes = mix(0.6, 1 - (0.45 + 0.65 * open) * smoothstep(0.05, 0.5, cell.y - cell.x), seeCell);
  const old = foamPatch(q * vec2(0.4, 1.25) + vec2(31.7, 11.3), share, footprint, 0.12) * holes;
  return mix(fresh, old, age);
}

function crestOf(height: f32, level: f32, amplitude: f32): f32 {
  return smoothstep(0.22, 0.5, (height - level) / max(V.hs * amplitude, 0.3)) * smoothstep(0.03, 0.12, amplitude);
}

function frontOf(slopes: vec2): f32 {
  const heading = vec2(cos(V.windAngle), sin(V.windAngle));
  return smoothstep(0.02, 0.14, -dot(slopes, heading));
}

@compute([8, 8, 1])
export function surfStep(gid: builtin<"global_invocation_id">): void {
  const at = gid.xy + vec2u(V.tile);
  const p = ((vec2(f32(at.x), f32(at.y)) + 0.5) / V.terrainGrid - 0.5) * V.terrainSize;
  const t = textureLoad(terrainTex, at, 0);
  const a = waveFactor(-t.x);
  let height = 0.0;
  let labelSlope = vec2(0, 0);
  for (let c: u32 = 0; c < 3; c++) {
    const uv = p / V.cascades[c].length;
    height += textureSampleLevel(disp, smp, uv, c, 0).y;
    labelSlope += textureSampleLevel(slope, smp, uv, c, 0).xy;
  }
  const level = shoreLevel(p, max(-t.z, 0));
  const breaking = surfBreaking(-t.x) * crestOf(height * a + level, level, a) * frontOf(labelSlope * a);
  const heading = vec2(cos(V.windAngle), sin(V.windAngle));
  const drift = heading * SURF_DRIFT * sqrt(9.81 * max(-t.x, 0.3)) * V.dt;
  const prev = textureSampleLevel(surfPrev, smp, (p - drift) / V.terrainSize + 0.5, 0);
  const active = max(prev.x * exp(-V.dt / SURF_ACTIVE_DECAY), breaking);
  const residual = max(prev.y * exp(-V.dt / SURF_RESIDUAL_DECAY), breaking);
  textureStore(surfNext, at, vec4(active, residual, breaking, 0));
}

// Distance along the refracted ray to the bed, by a damped fixed point on the height field.
function bedReach(from: vec3, dir: vec3): f32 {
  const down = max(-dir.y, 0.05);
  let reach = max(from.y - bedHeight(from.xz), 0) / down;
  for (let i = 0; i < 8; i++) {
    const p = from + dir * reach;
    reach = clamp(reach + (0.6 * (p.y - bedHeight(p.xz))) / down, 0, 1000);
  }
  return reach;
}

// Slope of one ripple layer, in world axes, averaged along the long axis of the pixel.
function rippleSlope(ground: vec2, longAxis: vec2, scale: f32, turn: f32): vec2 {
  const c = cos(turn);
  const s = sin(turn);
  let sum = vec2(0, 0);
  for (let k = 0; k < ANISOTROPY; k++) {
    const at = ground + longAxis * ((f32(k) + 0.5) / f32(ANISOTROPY) - 0.5);
    const turned = vec2(c * at.x + s * at.y, c * at.y - s * at.x) * scale;
    sum += textureSampleLevel(slope, smp, turned / V.cascades[2].length, 2, 0).xy;
  }
  sum /= f32(ANISOTROPY);
  return vec2(c * sum.x - s * sum.y, s * sum.x + c * sum.y);
}

@fragment
export function fs(w: WaterVarying): vec4 {
  const gx = dpdx(w.ground);
  const gy = dpdy(w.ground);
  const footprint = max(length(gx), length(gy));
  const longAxis = select(gy, gx, length(gx) > length(gy));
  const narrow = max(min(length(gx), length(gy)), footprint / f32(ANISOTROPY));
  let labelSlope = vec2(0, 0);
  let stretch = vec3(0, 0, 0);
  // The Cox-Munk slope below the cascades, which the reference surface has too (pt-rough.shade.ts).
  // V.debug 23 leaves it out (REPORT.md section 17).
  let hidden = select(O.subgridSlope, 0.0, V.debug == 23);
  for (let c: u32 = 0; c < 3; c++) {
    const texel = V.cascades[c].length / 256;
    const seen = max(1 - smoothstep(0.6, 1.6, narrow / texel), V.fadeOff);
    let sl = vec4(0, 0, 0, 0);
    let fold = 0.0;
    for (let k = 0; k < ANISOTROPY; k++) {
      const at = w.ground + longAxis * ((f32(k) + 0.5) / f32(ANISOTROPY) - 0.5);
      const uv = at / V.cascades[c].length;
      sl += textureSampleLevel(slope, smp, uv, c, 0);
      fold += textureSampleLevel(disp, smp, uv, c, 0).w;
    }
    sl /= f32(ANISOTROPY);
    labelSlope += sl.xy * seen;
    stretch += vec3(sl.z, sl.w, fold / f32(ANISOTROPY)) * seen;
    hidden += (1 - seen) * V.cascades[c].variance * w.amplitude * w.amplitude;
  }
  labelSlope *= w.amplitude;
  stretch *= w.amplitude;
  // Gusts: the ripples are stronger in patches that are drawn out downwind.
  const gustAt = vec2(dot(w.ground, vec2(cos(V.windAngle), sin(V.windAngle))) / 37, dot(w.ground, vec2(-sin(V.windAngle), cos(V.windAngle))) / 13);
  const gust = clamp(1 + 1.4 * gnoise(gustAt - vec2(V.time * 0.12, 0)) + 0.7 * gnoise(gustAt * 3.1 + vec2(4.1, 9.2)), 0.25, 1.9);
  const rippleTexel = V.cascades[2].length / (256 * RIPPLE_SCALE);
  const rippleSeen = (1 - smoothstep(1.0, 3.5, narrow / rippleTexel)) * select(1.0, 0.0, V.debug == 23);
  const rippleVariance = RIPPLE_SHARE * O.subgridSlope;
  const rippleGain = sqrt(0.5 * rippleVariance * gust / max(V.cascades[2].variance, 1e-5)) * rippleSeen;
  labelSlope += (rippleSlope(w.ground, longAxis, RIPPLE_SCALE, 0.45) + rippleSlope(w.ground + vec2(5.31, 2.77), longAxis, RIPPLE_SCALE * 0.47, -0.5)) * rippleGain;
  hidden = max(hidden + (gust - 1) * rippleVariance - gust * rippleVariance * rippleSeen * rippleSeen, 0.002);
  const area = max((1 + stretch.x) * (1 + stretch.y) - stretch.z * stretch.z, 0.25);
  const slopes = vec2((1 + stretch.y) * labelSlope.x - stretch.z * labelSlope.y, (1 + stretch.x) * labelSlope.y - stretch.z * labelSlope.x) / area;
  const foamAt = textureSample(foam, smp, w.ground / V.cascades[0].length);
  const toEye = normalize(V.camera - w.world);
  const range = distance(V.camera, w.world);
  const resolved = normalize(vec3(-slopes.x, 1, -slopes.y));
  const n = select(resolved, reflect(resolved, toEye), dot(resolved, toEye) < 0);
  const frame = slopeFrame(n, V.windAngle, hidden, O.upwindShare);
  // The slope also changes inside the pixel: a linear change across it has the variance of its
  // two screen derivatives over 12. V.debug 28 adds it (REPORT.md section 17).
  const heading = vec2(cos(V.windAngle), sin(V.windAngle));
  const sideways = vec2(-heading.y, heading.x);
  const dx = dpdx(slopes);
  const dy = dpdy(slopes);
  const spread = vec2(dot(dx, heading) * dot(dx, heading) + dot(dy, heading) * dot(dy, heading), dot(dx, sideways) * dot(dx, sideways) + dot(dy, sideways) * dot(dy, sideways)) / 12;
  frame.variance += select(vec2(0, 0), min(spread, vec2(0.1, 0.1)), V.debug == 28);
  const reflectance = meanFresnel(dot(n, toEye), sqrt(directionVariance(frame, toEye)), O.index);
  const sky = meanSky(frame, toEye);
  const sun = V.sunDir;
  const sunOn = select(1.0, 0.0, V.debug == 21);
  const sparkle = V.sunIrradiance * sunGlitter(frame, toEye, sun, O.index) * step(0, sun.y) * sunOn;

  const px = vec2i(w.pos.xy);
  const straight = textureLoad(sceneColor, px, 0).rgb;
  const straightDepth = textureLoad(sceneDepth, px, 0).x;
  const straightBed = unproject(px, straightDepth);
  const straightSky = straightDepth > 0.99999;
  if (V.waterOff > 0 || (!straightSky && distance(straightBed, V.camera) < range)) {
    const there = select(distance(straightBed, V.camera), 60000.0, straightSky);
    return vec4(select(display(straight, V.exposure), straight, V.debug > 19.5), select(1.0, there, V.debug == 29));
  }
  const inWater = refract(-toEye, n, 1 / O.index);
  const reach = bedReach(w.world, inWater);
  const open = inWater.y > -0.02 || reach >= 999;
  const path = select(reach, 1000, open);
  let through = vec3(0, 0, 0);
  if (!open && reach < 200) {
    const hit = w.world + inWater * reach;
    through = groundShade(vec3(hit.x, bedHeight(hit.xz), hit.z), true).radiance * transmittance(path);
  }

  const sunInWater = refract(-sun, vec3(0, 1, 0), 1 / O.index);
  const sunDown = max(-sunInWater.y, 0.05);
  const beam = V.sunIrradiance * (1 - fresnel(sun.y, O.index)) * (max(sun.y, 0) / sunDown);
  const sunScatter = beam * inScatter(dot(sunInWater, -inWater), path, -inWater.y, sunDown);
  const skyEnter = V.skyIrradiance * (1 - fresnel(0.5, O.index));
  const skyScatter = (skyEnter * deepReflectance() / PI) * (vec3(1, 1, 1) - transmittance(2 * path));
  const still = terrainSample(w.ground);
  const level = shoreLevel(w.ground, max(-still.z, 0));
  // Water high on a wave is thin and steep, so more light crosses it, most of all against the sun.
  // A trough is deep and darker. The body colour changes with both.
  const lift = (w.world.y - level) / max(V.hs * w.amplitude, 0.3);
  const high = smoothstep(-0.15, 0.55, lift) * smoothstep(0.03, 0.12, w.amplitude);
  const steep = smoothstep(0.05, 0.45, length(slopes));
  const flatSun = normalize(vec3(sun.x, 0, sun.z) + vec3(0, 0, 1e-5));
  const against = max(dot(-toEye, flatSun), 0);
  const lit = V.sunIrradiance * (max(sun.y, 0) + 0.6 * against * against) + V.skyIrradiance;
  const glow = lit * transmittance(CREST_PATH) * (CREST_GLOW / PI) * high * (0.35 + 0.65 * steep);
  const body = through + (sunScatter + skyScatter) * (0.8 + 0.9 * high);
  const leaving = (body + glow) * ((1 - reflectance) / (O.index * O.index));

  let color = leaving + sky * reflectance + sparkle;
  const crest = crestOf(w.world.y, level, w.amplitude);
  const patches = smoothstep(0.05, 0.45, gnoise(w.ground / 11 + vec2(V.time * 0.05, 0)));
  const surf = surfBreaking(-still.x);
  const thickness = w.world.y - terrainSample(w.world.xz).x;
  const lip = (1 - smoothstep(0.015, 0.07, thickness)) * step(-0.5, still.z);
  const front = frontOf(slopes);
  const trail = textureSample(surfHist, clampSmp, w.ground / V.terrainSize + 0.5);
  // V.foamScale sets the open-sea cover to the whitecap coverage of the wind (REPORT.md section 18).
  const active = max(foamAt.x * V.foamScale, max(max(surf * crest * front, trail.x), lip));
  const residual = max(foamAt.y * V.foamScale, max(max(surf * max(crest * max(front, 0.55), 0.3 * patches), trail.y), lip * 0.8));
  const cover = foamCover(w.ground, active, residual, footprint);
  const foamNormal = normalize(n + vec3(0, 1, 0));
  const foamLight = V.sunIrradiance * max(dot(foamNormal, sun), 0) + V.skyIrradiance;
  const foamOn = select(1.0, select(0.0, 1.0, V.debug == 22 || V.debug == 29), V.debug > 19.5);
  color = mix(color, (foamLight * O.foamAlbedo) / PI, cover * foamOn);
  if (V.debug == 4) {
    color = through;
  }
  if (V.debug == 5) {
    color = sunScatter;
  }
  if (V.debug == 6) {
    color = skyScatter;
  }
  if (V.debug == 7) {
    color = sky * reflectance + sparkle;
  }
  if (V.debug == 3) {
    color = V.sunIrradiance * vec3(foamAt.w, clamp(1 - foamAt.z, 0, 1) * 0.5, foamAt.y) * 0.2;
  }
  if (V.debug == 8) {
    color = V.sunIrradiance * vec3(cover, cover, cover) * 0.2;
  }
  if (V.debug == 24) {
    color = sky * reflectance;
  }
  if (V.debug == 25) {
    color = leaving;
  }
  if (V.debug == 30) {
    return vec4(cover, cover, cover, 1);
  }
  color = aerial(color, -toEye, range);
  const edge = smoothstep(0.0, 0.03, path);
  color = mix(straight, color, edge);
  return vec4(select(display(color, V.exposure), color, V.debug > 19.5), select(1.0, range, V.debug == 29));
}
