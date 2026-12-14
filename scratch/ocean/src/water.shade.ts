"use typeshade";

import { V, viewDir, unproject, gridCorner } from "./frame.shade.ts";
import { terrainSample, terrainTex, bedHeight, clampSmp } from "./terrain.shade.ts";
import { groundShade, slope, smp } from "./bed.shade.ts";
import { cellHash, hash32, unitOf, wnoise } from "./noise.shade.ts";
import { aerial } from "./sky.shade.ts";
import { slabThrough } from "./slab.shade.ts";
import { Surf, shoreLevel, swashState, surfWaves, waveFactor, surfBreaking, surfFactor } from "./shore.shade.ts";
import { O, fresnel, inScatter, deepReflectance, transmittance, display } from "./optics.shade.ts";
import { slopeFrame, directionVariance, sunGlitter, meanFresnel, meanSky, skyEscape, nextWave } from "./glitter.shade.ts";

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
// Foam (REPORT.md section 19.4). Fresh foam reflects most of the light; old foam less.
const FRESH_ALBEDO: f32 = 0.92;
const FOAM_TRACE: f32 = 0.055;
const BUBBLE_ALBEDO: f32 = 0.2;
// Water that the light of a thin foam crosses among the bubbles, m (REPORT.md section 20.1).
const THIN_PATH: f32 = 3.0;
// Mineral particles that the breaking waves stir up, per g/m^3 at 680, 550 and 440 nm
// (SEDIMENT of physics.ts).
const SEDIMENT_ABSORPTION: vec3 = vec3(0.0022, 0.011, 0.0426);
const SEDIMENT_BACKSCATTER: f32 = 0.0095;
// Depth under a pixel at which the thickness of its wave is taken, m. A choice, from no source.
const CHORD_DEPTH: f32 = 0.25;
const SURF_TAKEOVER: f32 = 0.4;
const NOISE_SLOPE: f32 = 1.5;
// Seconds that a foam has lived, from the two amounts that every foam source writes: active decays
// with SURF_ACTIVE_DECAY and residual with SURF_RESIDUAL_DECAY, so their ratio gives the time
// (REPORT.md section 25). The films of an old foam burst: its holes open and join between
// RIPE_FROM and RIPE_TO seconds. CHOICE: both times and every HOLE_ number.
const AGE_RATE: f32 = 1 / SURF_ACTIVE_DECAY - 1 / SURF_RESIDUAL_DECAY;
const RIPE_FROM: f32 = 1.0;
const RIPE_TO: f32 = 6.0;
// The gap between the two nearest sites above which a film is open, young and ripe, and the half
// width of its edge.
const HOLE_RIM: vec2 = vec2(0.44, 0.17);
const HOLE_EDGE: f32 = 0.12;
// How clear an open place is, young and ripe, and how much of that the noise of the place adds.
const HOLE_CLEAR: vec2 = vec2(0.6, 0.8);
const HOLE_PATCHY: f32 = 0.4;
// Walls that have burst: noise that lifts the gap of a ripe foam, so that two holes become one.
const HOLE_BURST: f32 = 0.6;
// The mean opacity of the pattern, young and ripe (tools/holemean.ts), for a pixel too far to see it.
const HOLE_MEAN: vec2 = vec2(0.72, 0.3);

declare const disp: texture_2d_array<f32>;
declare const dispPrev: texture_2d_array<f32>;
declare const foam: texture_2d<f32>;
declare const surfPrev: texture_2d<f32>;
declare const surfNext: texture_storage_2d<"rgba16float", "write">;
declare const sceneColor: texture_2d<f32>;
declare const sceneDepth: texture_2d<f32>;

interface WaterVarying {
  pos: builtin<"position">;
  ground: vec2;
  world: vec3;
  amplitude: f32;
  motion: vec2;
}

interface WaterOut {
  color: vec4;
  motion: vec4;
}

function plain(color: vec4): WaterOut {
  return { color: color, motion: vec4(0, 0, 0, 0) };
}

function noSurf(): Surf {
  return { height: 0, slope: vec2(0, 0), active: 0, residual: 0, weight: 0, crest: 0, shift: vec2(0, 0), fade: 1, carried: vec2(0, 0), phase: 0, amplitude: 0, widths: vec2(0, 0), run: 0, seaward: vec2(0, 0) };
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
  // V.tile.x is the first vertex of a band of the grid, so that one frame can take several
  // submissions (REPORT.md section 19.4).
  const cell = gridCorner(vi + u32(V.tile.x), u32(V.grid.x));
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
  let surf: Surf = noSurf();
  if (!skipped(256)) {
    surf = surfWaves(g.xz, t);
  }
  // In the surf zone the shore waves take over from the waves of the open sea.
  const a = waveFactor(-t.x) * (1 - SURF_TAKEOVER * surf.weight);
  const rest = vec3(g.x, shoreLevel(g.xz, max(-t.z, 0)) + surf.height, g.z);
  const world = rest + offset * a;
  // The motion of the point with this label over the last step of the sea, on the screen (REPORT.md
  // section 31). The shore waves and the swash level are not moved: their motion is not in it.
  let motion = vec2(0, 0);
  if (V.motion > 0.5) {
    let before = offset;
    if (V.motion < 1.5) {
      before = vec3(0, 0, 0);
      for (let c: u32 = 0; c < 3; c++) {
        before += textureSampleLevel(dispPrev, smp, g.xz / V.cascades[c].length, c, 0).xyz * keep(c, spacing);
      }
    }
    const now = V.viewProj0 * vec4(world, 1);
    const then = V.prevViewProj0 * vec4(rest + before * a, 1);
    motion = select(vec2(0, 0), (then.xy / then.w - now.xy / now.w) * vec2(0.5, -0.5), now.w > 0 && then.w > 0);
  }
  return { pos: V.viewProj * vec4(world, 1), ground: g.xz, world, amplitude: a, motion };
}

@vertex
export function screenVs(vi: builtin<"vertex_index">): vec4 {
  return vec4(f32(vi & 1) * 4 - 1, f32(vi >> 1) * 4 - 1, 1, 1);
}

@fragment
export function blitFsTaa(p: builtin<"position">): WaterOut {
  return plain(blitColor(p));
}

@fragment
export function blitFs(p: builtin<"position">): vec4 {
  return blitColor(p);
}

function blitColor(p: vec4): vec4 {
  const px = vec2i(p.xy);
  const linear = textureLoad(sceneColor, px, 0).rgb;
  const depth = textureLoad(sceneDepth, px, 0).x;
  // V.debug 29 is the frame that post.shade.ts resolves: linear, with the distance in alpha.
  const range = select(distance(unproject(px, depth), V.camera), 60000.0, depth > 0.99999);
  return vec4(select(display(linear, V.exposure), linear, V.debug > 19.5), select(1.0, range, V.debug == 29));
}

function cellular(p: vec2): vec2 {
  // The four cells nearest to p. The sites keep to the middle 0.7 of their cells, so the two
  // nearest sites are almost always among these four.
  const base = floor(p - vec2(0.5, 0.5));
  const f = p - base;
  let nearest = 8.0;
  let second = 8.0;
  for (let j = 0; j <= 1; j++) {
    for (let i = 0; i <= 1; i++) {
      const h = cellHash(vec2i(base) + vec2i(i, j));
      const site = vec2(f32(i), f32(j)) + vec2(0.15, 0.15) + 0.7 * vec2(unitOf(h), unitOf(hash32(h ^ 0x68bc21eb)));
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
// z is the change of that number across one pixel, from the slope of the octaves that the pixel sees
// (the gradient of the noise is about NOISE_SLOPE per cell; a choice, from the look of wnoise).
function foamNoise(p: vec2, footprint: f32): vec3 {
  let sum = 0.0;
  let kept = 0.0;
  let moved = 0.0;
  let size = 1.6;
  let amplitude = 0.5;
  for (let o = 0; o < 5; o++) {
    const see = 1 - smoothstep(0.25, 0.7, footprint / size);
    if (see > 0) {
      sum += amplitude * see * wnoise(p / size + vec2(f32(o) * 5.3, f32(o) * 2.9));
    }
    kept += amplitude * amplitude * see * see;
    moved += amplitude * amplitude * see * see * footprint * footprint / (size * size);
    size *= 0.47;
    amplitude *= 0.68;
  }
  const total = 0.461;
  const gain = 9.5 * sqrt(total / max(kept, 0.002));
  const value = 1 / (1 + exp(-gain * sum));
  return vec3(value, 1 - kept / total, gain * value * (1 - value) * NOISE_SLOPE * sqrt(moved));
}

// One age of foam: how much of the pixel it covers and how thick it is. The cover is a soft
// threshold of the fractal noise, and the thickness grows from the edge of a patch to its middle.
class FoamLayer {
  cover: f32;
  thick: f32;
}

function foamPatch(p: vec2, share: f32, footprint: f32, soft: f32): FoamLayer {
  const n = foamNoise(p, footprint);
  const depth = n.x - (1 - share);
  const wide = soft + V.foamAa * 0.5 * n.z;
  const inside = smoothstep(-wide, wide, depth) * clamp(share / max(soft, 1e-3), 0, 1);
  const thick = clamp(depth * 3.0 + 0.2, 0, 1);
  return { cover: mix(inside, share, n.y), thick: mix(thick, 0.45, n.y) };
}

class Foam {
  cover: f32;
  thick: f32;
  age: f32;
  under: f32;
  height: f32;
}

// Cells of one size read as a grid, so the bubble cells have two sizes: CELL_SMALL on most of the
// surface and CELL_LARGE in patches, with their walls bent. Old foam has small holes everywhere, in
// these same cells, and large holes in places. CHOICE: every number from here to the end of fineCells.
const CELL_SMALL: f32 = 0.075;
const CELL_LARGE: f32 = 0.17;
// What a small hole takes of the clearness of a large one.
const HOLE_SMALL_SHARE: f32 = 0.75;
// Height of the dome of a bubble cell per metre of its size, so that a small cell is not steeper
// than a large one. A large cell keeps 2 cm.
const CELL_RISE: f32 = 0.02 / CELL_LARGE;

class Cells {
  nearest: f32;
  gap: f32;
  see: f32;
  bend: vec2;
  size: f32;
  pixel: f32;
}

function fineCells(q: vec2, footprint: f32): Cells {
  const large = smoothstep(0.0, 0.25, wnoise(q / 0.75 + vec2(3.1, 5.7)));
  const size = mix(CELL_SMALL, CELL_LARGE, large);
  const see = 1 - smoothstep(0.2, 0.8, footprint / size);
  let found = vec2(0.5, 1);
  let bend = vec2(0, 0);
  if (see > 0) {
    bend = see * vec2(wnoise(q / 0.15 + vec2(0.7, 2.3)), wnoise(q / 0.15 + vec2(6.4, 8.9)));
    const at = q + 0.07 * bend;
    let small = vec2(0, 0);
    let wide = vec2(0, 0);
    if (large < 1) {
      small = cellular(at / CELL_SMALL + vec2(1.7, 5.1));
    }
    if (large > 0) {
      wide = cellular(at / CELL_LARGE + vec2(9.2, 0.4));
    }
    found = vec2(mix(small.x, wide.x, large), mix(small.y - small.x, wide.y - wide.x, large));
  }
  return { nearest: found.x, gap: found.y, see: see, bend: bend, size: size, pixel: footprint / size };
}

// Foam of two ages. Fresh foam is a dense patch whose thin rim breaks into lace. Old foam is
// thinner, drawn out downwind and full of holes. Under fresh foam a cloud of bubbles is wider
// than the patch. The share of the surface that the foam covers follows the simulated amount, so
// the mean cover does not change much with the distance.
function foamLook(label: vec2, active: f32, residual: f32, footprint: f32): Foam {
  // A trace of foam covers little and costs as much as a patch, so it fades out below FOAM_TRACE.
  const raw = clamp(max(active, residual), 0, 1);
  const amount = raw * smoothstep(0.5 * FOAM_TRACE, FOAM_TRACE, raw);
  // Most foam is one age or the other, so that only one of the two is computed.
  const age = smoothstep(0.2, 0.8, 1 - 1.8 * active / max(residual, 1e-3));
  if (amount <= 0) {
    return { cover: 0, thick: 0, age: age, under: 0, height: 0 };
  }
  const wind = vec2(cos(V.windAngle), sin(V.windAngle));
  const plain = vec2(dot(label, wind), dot(label, vec2(-wind.y, wind.x)));
  const bend = 0.45 * vec2(wnoise(plain / 2.7), wnoise(plain / 2.7 + vec2(5.3, 1.9)));
  const seeCurl = 1 - smoothstep(0.2, 0.8, footprint / 0.63);
  let curl = vec2(0, 0);
  if (seeCurl > 0) {
    curl = 0.14 * seeCurl * vec2(wnoise(plain / 0.63 + vec2(8.1, 3.3)), wnoise(plain / 0.63 + vec2(1.4, 6.8)));
  }
  const q = plain + bend + curl;
  // The simulated amount is smooth over metres. Noise of its mean breaks its contour, so that a
  // single breaking spot does not stay a disc.
  const seeBroken = 1 - smoothstep(0.2, 0.8, footprint / 0.8);
  let broken = 0.0;
  if (seeBroken > 0) {
    broken = (0.55 * wnoise(q / 0.8 + vec2(6.1, 2.2)) + 0.35 * wnoise(q / 0.29 + vec2(2.7, 7.4))) * seeBroken;
  }
  const share = clamp(min(amount, 0.8) + broken * min(amount, 0.55), 0, 0.9);
  const fine = fineCells(q, footprint);
  const seeFine = fine.see;
  // How strong the bubble pattern is, and how thick its walls are, change from place to place.
  const vary = wnoise(q / 0.55 + vec2(4.4, 1.7));
  const strength = clamp(0.75 + 1.3 * vary, 0.15, 1.2);
  const thickness = clamp(1 - 1.4 * vary, 0.45, 1.8);
  const wall = 1 - smoothstep(0.03, 0.4 * thickness + V.foamAa * fine.pixel, fine.gap);
  const lace = clamp(0.62 + strength * seeFine * (0.25 + 0.75 * wall - 0.62), 0, 1);
  // Each age is computed only where the pixel holds it.
  let freshCover = 0.0;
  let freshThick = 0.0;
  let freshBody = 0.0;
  if (age < 0.99) {
    const young = foamPatch(q * vec2(1.35, 0.8), share, footprint, 0.09);
    freshCover = young.cover * mix(lace, 1.0, young.thick);
    freshThick = young.thick;
    freshBody = young.cover;
  }
  let oldCover = 0.0;
  let oldThick = 0.0;
  let oldBody = 0.0;
  if (age > 0.01) {
    const seeCell = 1 - smoothstep(0.2, 0.8, footprint / 0.34);
    const ripe = smoothstep(RIPE_FROM, RIPE_TO, log(max(residual, 1e-3) / clamp(active, 1e-5, max(residual, 1e-3))) / AGE_RATE);
    const far = mix(HOLE_MEAN.x, HOLE_MEAN.y, ripe);
    let holes = far;
    if (seeCell > 0) {
      const cell = cellular((q + 0.08 * fine.bend) / 0.34 + vec2(7.3, 2.9));
      // How open the old foam is changes from place to place.
      const open = smoothstep(-0.35, 0.35, wnoise(q / 0.9 + vec2(2.2, 7.7)));
      const burst = ripe * max(wnoise(q / 0.45 + vec2(4.9, 0.6)) + 0.05, 0) * HOLE_BURST;
      const rim = mix(HOLE_RIM.x, HOLE_RIM.y, ripe);
      const edgeLarge = HOLE_EDGE + V.foamAa * footprint / 0.34;
      const edgeSmall = HOLE_EDGE + V.foamAa * fine.pixel;
      const large = smoothstep(rim - edgeLarge, rim + edgeLarge, cell.y - cell.x + burst) * smoothstep(-0.2 - V.foamAa * NOISE_SLOPE * 0.5 * footprint / 1.1, 0.1 + V.foamAa * NOISE_SLOPE * 0.5 * footprint / 1.1, wnoise(q / 1.1 + vec2(6.6, 3.3)));
      const small = mix(1 - rim, smoothstep(rim - edgeSmall, rim + edgeSmall, fine.gap + burst + 0.8 * vary), seeFine);
      const hole = max(large, HOLE_SMALL_SHARE * small);
      holes = mix(far, max(1 - (mix(HOLE_CLEAR.x, HOLE_CLEAR.y, ripe) + HOLE_PATCHY * open) * hole, 0), seeCell);
    }
    const worn = foamPatch(q * vec2(0.7, 1.2) + vec2(31.7, 11.3), share, footprint, 0.16);
    const speckle = clamp(0.7 + strength * seeFine * (0.3 + 0.9 * wall - 0.7), 0, 1.2);
    oldCover = worn.cover * holes * mix(speckle, 1.0, 0.5 * worn.thick);
    oldThick = 0.65 * worn.thick;
    oldBody = worn.cover;
  }
  const cover = mix(freshCover, oldCover, age);
  // The outline of the patch, without the walls and holes. The height follows it: a height that
  // follows the cover steps at every wall, and the walls then read as engraved lines (section 26).
  const body = mix(freshBody, oldBody, age);
  const thick = mix(freshThick, oldThick, age);
  const cloud = wnoise(q / 1.7 + vec2(3.7, 8.2)) + 0.5 * wnoise(q / 0.8 + vec2(1.1, 4.6));
  const under = smoothstep(-0.3, 0.4, 0.8 * cloud + share - 0.7) * clamp(share * 1.6, 0, 1) * (1 - 0.65 * age);
  const seeLump = 1 - smoothstep(0.2, 0.8, footprint / 0.31);
  let lumps = (1 - smoothstep(0.0, 0.9, fine.nearest)) * CELL_RISE * fine.size * seeFine * strength;
  if (seeLump > 0) {
    lumps += 0.025 * wnoise(q / 0.31) * seeLump;
  }
  return { cover: cover, thick: thick, age: age, under: under, height: (0.09 * thick + lumps) * clamp(body * 2, 0, 1) };
}

function surfClump(at: vec2): f32 {
  return clamp(1 + 1.6 * wnoise(at / 3.5 + vec2(3.3, 9.1)) + 1.1 * wnoise(at / 9.0 + vec2(8.4, 2.6)), 0, 1.8);
}

// Windrows: thin lines of old foam along the wind, which grow with the wind speed. The share of
// the surface that they cover is small; it is not part of the simulated foam.
function streakCover(label: vec2, footprint: f32): f32 {
  const strength = smoothstep(8.0, 18.0, V.windSpeed);
  if (strength <= 0) {
    return 0;
  }
  const wind = vec2(cos(V.windAngle), sin(V.windAngle));
  const plain = vec2(dot(label, wind), dot(label, vec2(-wind.y, wind.x)));
  const sway = 0.9 * wnoise(plain / 13) + 0.25 * wnoise(plain / 2.9);
  const row = vec2(plain.x / 24, plain.y / 1.5 + sway);
  const value = wnoise(row) + 0.45 * wnoise(row * 2.3 + vec2(7.7, 3.1));
  const broken = smoothstep(-0.1, 0.45, wnoise(plain / vec2(2.4, 0.7) + vec2(2.9, 4.4)));
  const patchy = smoothstep(-0.15, 0.4, wnoise(plain / 47 + vec2(9.4, 1.2)));
  const seeGrain = 1 - smoothstep(0.2, 0.8, footprint / 0.16);
  let grain = 0.0;
  if (seeGrain > 0) {
    grain = wnoise(plain / vec2(0.34, 0.16) + vec2(2.4, 9.9)) + 0.5 * wnoise(plain / 0.07);
  }
  const dots = mix(0.5, smoothstep(-0.3, 0.35, grain), seeGrain);
  const line = smoothstep(0.45 - V.foamAa * footprint, 0.8 + V.foamAa * footprint, value) * broken * dots;
  const see = 1 - smoothstep(0.2, 0.9, footprint / 0.75);
  return mix(0.03, line, see) * patchy * strength * 0.7;
}

function skipped(bit: u32): bool {
  return (u32(V.skip) & bit) != 0;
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
    const miss = p.y - bedHeight(p.xz);
    if (abs(miss) < 0.002 * reach + 0.005) {
      break;
    }
    reach = clamp(reach + (0.6 * miss) / down, 0, 1000);
  }
  return reach;
}

// Height of the two long cascades at a label.
function longWaves(label: vec2, amplitude: f32, footprint: f32): f32 {
  let height = 0.0;
  for (let c: u32 = 0; c < 2; c++) {
    height += textureSampleLevel(disp, smp, label / V.cascades[c].length, c, 0).y * amplitude * keep(c, footprint);
  }
  return height;
}

// The thickness of the wave behind a pixel: a level ray CHORD_DEPTH under it, away from the eye,
// until it passes above the surface, which is the back of the wave. x is the length, or -1 when it
// stays under water; yz is the slope of the surface there. The surface is the long cascades against
// their own height at the pixel, so that the sideways displacement of the pixel does not move it.
function seaChord(label: vec2, along: vec2, amplitude: f32, footprint: f32): vec3 {
  const level = longWaves(label, amplitude, footprint) - CHORD_DEPTH;
  let before = 0.0;
  let under = -CHORD_DEPTH;
  let t = 0.35;
  for (let i = 0; i < 6; i++) {
    const above = level - longWaves(label + along * t, amplitude, footprint);
    if (above > 0) {
      const reach = before + (t - before) * clamp(-under / max(above - under, 1e-4), 0, 1);
      const at = label + along * reach;
      let tilt = vec2(0, 0);
      for (let c: u32 = 0; c < 2; c++) {
        tilt += textureSampleLevel(slope, smp, at / V.cascades[c].length, c, 0).xy * amplitude * keep(c, footprint);
      }
      return vec3(reach, tilt.x, tilt.y);
    }
    before = t;
    under = above;
    t *= 1.85;
  }
  return vec3(-1, 0, 0);
}

// The same for a wave of the surf zone, from its profile.
function surfChord(surf: Surf, along: vec2): vec3 {
  const here = surf.phase / select(surf.widths.y, surf.widths.x, surf.phase < 0);
  const level = surf.amplitude * exp(-here * here) - CHORD_DEPTH;
  const toSea = dot(along, surf.seaward) / max(surf.run, 0.1);
  let before = 0.0;
  let under = -CHORD_DEPTH;
  let t = 0.2;
  for (let i = 0; i < 6; i++) {
    const u = surf.phase + toSea * t;
    const width = select(surf.widths.y, surf.widths.x, u < 0);
    const shape = surf.amplitude * exp(-(u * u) / (width * width));
    const above = level - shape;
    if (above > 0) {
      const reach = before + (t - before) * clamp(-under / max(above - under, 1e-4), 0, 1);
      const rise = shape * (-2 * u / (width * width)) / max(surf.run, 0.1);
      const tilt = surf.seaward * clamp(rise, -1, 1);
      return vec3(reach, tilt.x, tilt.y);
    }
    before = t;
    under = above;
    t *= 1.85;
  }
  return vec3(-1, 0, 0);
}

// Light that crosses a wave crest: the crest is a slab of water with upright faces, one towards
// the eye and one at the back, `thickness` apart (slab.shade.ts). The sun and sky enter the back
// face from the water surface there, whose normal is `back`; the refracted sun goes mostly down,
// and only its part towards the eye crosses. Radiance in the water, just under the front face.
function waveLight(back: vec3, toViewer: vec2, inWater: vec3, thickness: f32): vec3 {
  const axis = vec3(toViewer.x, 0, toViewer.y);
  const muV = clamp(dot(-inWater, axis), 0.1, 1);
  // Half of the sky on an upright face, as one beam at the cosine 0.6.
  let light = V.skyIrradiance * (0.5 * 0.93) * slabThrough(thickness, 0.6, muV, dot(axis, -inWater));
  const lit = dot(V.sunDir, back);
  if (lit > 0 && V.sunDir.y > 0) {
    const into = refract(-V.sunDir, back, 1 / O.index);
    const across = dot(into, axis);
    if (across > 0) {
      const down = max(-dot(into, back), 0.66);
      const flux = V.sunIrradiance * (lit * (1 - fresnel(lit, O.index)) * across / down);
      light += flux * slabThrough(thickness, clamp(across, 0.1, 1), muV, dot(into, -inWater));
    }
  }
  return light;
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

function shade(w: WaterVarying): WaterOut {
  const gx = dpdx(w.ground) * V.footprintScale;
  const gy = dpdy(w.ground) * V.footprintScale;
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
    const seen = max(1 - smoothstep(0.6, 1.6, narrow / texel), V.fadeOff) * select(1.0, 0.0, skipped(u32(16384) << c));
    let sl = vec4(0, 0, 0, 0);
    let fold = 0.0;
    // As many taps as the pixel is long against its short side.
    const taps = select(i32(clamp(ceil(footprint / narrow - 0.25), 1, f32(ANISOTROPY))), 1, skipped(1));
    for (let k = 0; k < taps; k++) {
      const at = w.ground + longAxis * ((f32(k) + 0.5) / f32(taps) - 0.5);
      const uv = at / V.cascades[c].length;
      sl += textureSampleLevel(slope, smp, uv, c, 0);
      fold += textureSampleLevel(disp, smp, uv, c, 0).w;
    }
    sl /= f32(taps);
    labelSlope += sl.xy * seen;
    stretch += vec3(sl.z, sl.w, fold / f32(taps)) * seen;
    hidden += (1 - seen) * V.cascades[c].variance * w.amplitude * w.amplitude;
  }
  labelSlope *= w.amplitude;
  stretch *= w.amplitude;
  const still = terrainSample(w.ground);
  let surf: Surf = noSurf();
  if (!skipped(128)) {
    surf = surfWaves(w.ground, still);
  }
  // Gusts: the ripples are stronger in patches that are drawn out downwind.
  const gustAt = vec2(dot(w.ground, vec2(cos(V.windAngle), sin(V.windAngle))) / 37, dot(w.ground, vec2(-sin(V.windAngle), cos(V.windAngle))) / 13);
  const gust = clamp(1 + 1.4 * wnoise(gustAt - vec2(V.time * 0.12, 0)) + 0.7 * wnoise(gustAt * 3.1 + vec2(4.1, 9.2)), 0.25, 1.9);
  const rippleTexel = V.cascades[2].length / (256 * RIPPLE_SCALE);
  const rippleSeen = (1 - smoothstep(1.0, 3.5, narrow / rippleTexel)) * select(1.0, 0.0, V.debug == 23);
  const rippleVariance = RIPPLE_SHARE * O.subgridSlope;
  const rippleGain = sqrt(0.5 * rippleVariance * gust / max(V.cascades[2].variance, 1e-5)) * rippleSeen;
  if (!skipped(2)) {
    labelSlope += (rippleSlope(w.ground, longAxis, RIPPLE_SCALE, 0.45) + rippleSlope(w.ground + vec2(5.31, 2.77), longAxis, RIPPLE_SCALE * 0.47, -0.5)) * rippleGain;
  }
  hidden = max(hidden + (gust - 1) * rippleVariance - gust * rippleVariance * rippleSeen * rippleSeen, 0.002);
  const area = max((1 + stretch.x) * (1 + stretch.y) - stretch.z * stretch.z, 0.25);
  const slopes = vec2((1 + stretch.y) * labelSlope.x - stretch.z * labelSlope.y, (1 + stretch.x) * labelSlope.y - stretch.z * labelSlope.x) / area + surf.slope;
  // The simulated field has smooth contours; a bent lookup keeps a dense patch from being a disc.
  const ragged = 1.2 * vec2(wnoise(w.ground / 1.9), wnoise(w.ground / 1.9 + vec2(4.2, 7.9)));
  const foamAt = textureSample(foam, smp, (w.ground + ragged) / V.cascades[0].length);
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
  frame.variance += select(vec2(0, 0), min(spread, vec2(0.1, 0.1)), V.debug == 28 || skipped(131072));
  const reflectance = meanFresnel(dot(n, toEye), sqrt(directionVariance(frame, toEye)), O.index);
  let sky = vec3(0, 0, 0);
  if (!skipped(64)) {
    sky = meanSky(frame, toEye);
  }
  const sun = V.sunDir;
  const sunOn = select(1.0, 0.0, V.debug == 21 || skipped(4096));
  const sparkle = V.sunIrradiance * sunGlitter(frame, toEye, sun, O.index) * step(0, sun.y) * sunOn;

  const px = vec2i(w.pos.xy);
  const straight = textureLoad(sceneColor, px, 0).rgb;
  const straightDepth = textureLoad(sceneDepth, px, 0).x;
  const straightBed = unproject(px, straightDepth);
  const straightSky = straightDepth > 0.99999;
  // V.debug 40 to 43 give the inputs of one pixel to the CPU run of tools/dotcpu.ts (section 21).
  if (V.debug == 40) {
    return plain(vec4(w.world, 1 + f32(!straightSky && distance(straightBed, V.camera) < range)));
  }
  if (V.debug == 41) {
    return plain(vec4(w.ground, w.amplitude, range));
  }
  if (V.debug == 42) {
    return plain(vec4(straightBed, straightDepth));
  }
  if (V.debug == 43) {
    return plain(vec4(gx, gy));
  }
  // A far triangle of the grid spans metres along the view, so it cannot follow the swash level at
  // the water line, and the bed shows through the interpolated surface (REPORT.md section 21). Where
  // the bed that the pixel shows lies under the level at its own place, a sheet of water covers it.
  const nearer = !straightSky && distance(straightBed, V.camera) < range;
  let sheet = 0.0;
  if (!straightSky && (nearer || w.world.y - bedHeight(w.world.xz) < 0.03)) {
    sheet = max(shoreLevel(straightBed.xz, max(-terrainSample(straightBed.xz).z, 0)) - straightBed.y, 0);
  }
  // The foam and its derivatives come before this return, which differs from pixel to pixel. A
  // derivative after it makes the compiler compute all of this twice (REPORT.md section 29).
  const swash = swashState(w.ground, max(-still.z, 0));
  // Foam on the edge of the swash: dense while the water runs up, a thin rest while it drains.
  const thickness = max(w.world.y - terrainSample(w.world.xz).x, sheet);
  let edgeFoam = (1 - smoothstep(0.02, 0.16, thickness)) * (1 - smoothstep(12, 30, -still.z)) * step(-0.5, still.z);
  if (edgeFoam > 0) {
    const reach = V.foamAa * NOISE_SLOPE * 0.5 * footprint / 1.3;
    edgeFoam *= smoothstep(-0.35 - reach, 0.3 + reach, wnoise(w.ground / 1.3 + vec2(2.0, 8.0)));
  }
  const uprush = 1 - smoothstep(0.3, 0.55, swash.y);
  const drained = exp(-max(swash.y - 0.35, 0) * 0.5 * V.swashPeriod / 3.53);
  // V.foamScale sets the open-sea cover to the whitecap coverage of the wind (REPORT.md section 18).
  // The surf zone and the swash write the same two amounts (REPORT.md section 20.2).
  // The finest octaves of the foam noise drop out of a far pixel, and a broken crest becomes a smooth
  // white line there. The foam of the surf zone is therefore also clumped at 3.5 and 9 m, which a far
  // pixel still shows (a choice, from no source; REPORT.md section 24). V.skip 2048 leaves it out.
  let clump = 1.0;
  if (surf.residual > 0 && !skipped(2048)) {
    clump = surfClump(w.ground + surf.shift);
    if (surf.fade < 1) {
      clump = mix(surfClump(w.ground + surf.shift + surf.carried), clump, surf.fade);
    }
  }
  const active = max(foamAt.x * V.foamScale, max(surf.active * clump, edgeFoam * uprush));
  const residual = max(foamAt.y * V.foamScale, max(surf.residual * clump, edgeFoam * 0.7 * drained));
  const foamPixel = sqrt(footprint * narrow);
  let froth: Foam = { cover: 0, thick: 0, age: 0, under: 0, height: 0 };
  if (!skipped(4)) {
    froth = foamLook(w.ground + surf.shift, active, residual, foamPixel);
    // Foam of the surf zone, just after its pattern started again (REPORT.md section 28).
    if (surf.fade < 1 && surf.residual > 0) {
      const before = foamLook(w.ground + surf.shift + surf.carried, active, residual, foamPixel);
      froth = { cover: mix(before.cover, froth.cover, surf.fade), thick: mix(before.thick, froth.thick, surf.fade), age: mix(before.age, froth.age, surf.fade), under: mix(before.under, froth.under, surf.fade), height: mix(before.height, froth.height, surf.fade) };
    }
  }
  const sx = dpdx(w.world);
  const sy = dpdy(w.world);
  const riseX = dpdx(froth.height);
  const riseY = dpdy(froth.height);
  if (V.waterOff > 0 || (nearer && sheet <= 0)) {
    if (V.debug == 34) {
      return plain(vec4(-1, 0, 0, 1));
    }
    const there = select(distance(straightBed, V.camera), 60000.0, straightSky);
    return plain(vec4(select(display(straight, V.exposure), straight, V.debug > 19.5), select(1.0, there, V.debug == 29)));
  }
  const inWater = refract(-toEye, n, 1 / O.index);
  let reach = 1000.0;
  if (!skipped(16)) {
    reach = bedReach(w.world, inWater);
  }
  const open = inWater.y > -0.02 || reach >= 999;
  const path = select(reach, 1000, open);
  if (V.debug == 44) {
    return plain(vec4(path, reach, bedHeight(w.world.xz), shoreLevel(w.ground, max(-still.z, 0))));
  }
  let through = vec3(0, 0, 0);
  if (!open && reach < 200 && !skipped(32)) {
    const hit = w.world + inWater * reach;
    through = groundShade(vec3(hit.x, bedHeight(hit.xz), hit.z), true).radiance * transmittance(path);
  }

  const level = swash.x;
  // Light comes through the back of a thin wave (REPORT.md section 23).
  const lift = (w.world.y - level) / max(V.hs * w.amplitude, 0.3);
  // The share of the water column of this pixel that stands above the level, where light from the
  // back of the wave reaches it.
  const raised = max(w.world.y - level, 0);
  const inCrest = vec3(1, 1, 1) - transmittance(2 * raised);
  const toViewer = normalize(toEye.xz + vec2(1e-5, 0));
  let chord = vec3(-1, 0, 0);
  if (!skipped(512) && raised > 0.05) {
    if (surf.weight > 0.5) {
      if (surf.crest > 0.1) {
        chord = surfChord(surf, -toViewer);
      }
    } else if (lift > 0 && w.amplitude > 0.03) {
      chord = seaChord(w.ground, -toViewer, w.amplitude, narrow);
    }
  }
  const crossing = chord.x > 0;

  const sunInWater = refract(-sun, vec3(0, 1, 0), 1 / O.index);
  const sunDown = max(-sunInWater.y, 0.05);
  const beam = V.sunIrradiance * (1 - fresnel(sun.y, O.index)) * (max(sun.y, 0) / sunDown);
  const sunScatter = beam * inScatter(dot(sunInWater, -inWater), path, -inWater.y, sunDown);
  const skyEnter = V.skyIrradiance * (1 - fresnel(0.5, O.index));
  const skyScatter = (skyEnter * deepReflectance() / PI) * (vec3(1, 1, 1) - transmittance(2 * path));
  let wave = vec3(0, 0, 0);
  if (crossing) {
    wave = waveLight(normalize(vec3(-chord.y, 1, -chord.z)), toViewer, inWater, chord.x) * inCrest;
  }
  let body = through + sunScatter + skyScatter + wave;
  // The surf zone holds sand and silt that the breaking waves stir up. Their layer, of the depth
  // of the water, hides a part of what is under it and sends back light of its own (a two-stream
  // layer with R = 0.33 bb / a, as the deep water has).
  const silt = V.surfSediment * surfFactor(max(-still.z, 0));
  if (silt > 0) {
    const added = SEDIMENT_ABSORPTION * silt + vec3(SEDIMENT_BACKSCATTER * silt);
    const hidden2 = exp(-2 * added * path);
    const absorbing = O.attenuation - O.backscatter + SEDIMENT_ABSORPTION * silt;
    const backward = O.backscatter + vec3(SEDIMENT_BACKSCATTER * silt);
    const layer = backward * O.reflectanceFactor / absorbing;
    const filled = vec3(1, 1, 1) - exp(-2 * (absorbing + backward) * path);
    const down = V.sunIrradiance * (max(sun.y, 0) * (1 - fresnel(sun.y, O.index))) + skyEnter;
    const clear = deepReflectance() * (vec3(1, 1, 1) - transmittance(2 * path));
    body = body * hidden2 + down * (layer * filled - clear * hidden2) / PI;
  }
  const leaving = body * ((1 - reflectance) / (O.index * O.index));
  // The next wave hides a part of the reflected sky, most of it from a trough (REPORT.md section
  // 24). V.skip 1024 leaves it out.
  const heightSpread = 0.25 * V.hs * w.amplitude;
  if (!skipped(1024) && heightSpread > 0.01) {
    const out = reflect(-toEye, n);
    const up = vec3(out.x, abs(out.y), out.z);
    const mss = (V.cascades[0].variance + V.cascades[1].variance + V.cascades[2].variance) * w.amplitude * w.amplitude;
    const along = directionVariance(slopeFrame(vec3(0, 1, 0), V.windAngle, mss, O.upwindShare), up);
    const seen = skyEscape((w.world.y - level) / heightSpread, up.y, along);
    if (seen < 0.995) {
      sky = mix(nextWave(up, along, body, O.index), sky, seen);
    }
  }

  let color = leaving + sky * reflectance + sparkle;
  let streak = 0.0;
  if (!skipped(8)) {
    streak = streakCover(w.ground, foamPixel);
  }
  const foamOn = select(1.0, select(0.0, 1.0, V.debug == 22 || V.debug == 29), V.debug > 19.5);
  const opacity = min(froth.cover * mix(0.85, 1.15, froth.thick), 1);
  const cover = 1 - (1 - opacity) * (1 - streak);
  // Bubbles under the surface: a pale cloud of the colour of a short path through this water.
  const down = V.sunIrradiance * max(sun.y, 0) + V.skyIrradiance;
  const bubbleLight = down * transmittance(THIN_PATH) * (BUBBLE_ALBEDO / PI);
  color += bubbleLight * (1 - reflectance) * froth.under * foamOn;
  // The normal of the foam: the water normal, turned upward and bumped by the foam height
  // (surface gradient from screen derivatives, after M. Mikkelsen 2010; from memory).
  const base = normalize(n + vec3(0, 1, 0));
  const r1 = cross(sy, base);
  const r2 = cross(base, sx);
  const det = dot(sx, r1);
  const bump = (r1 * riseX + r2 * riseY) * sign(det);
  const foamNormal = normalize(base * max(abs(det), 1e-9) - bump);
  const albedo = mix(0.68, FRESH_ALBEDO, froth.thick) * (1 - 0.12 * froth.age);
  const foamLight = V.sunIrradiance * max(dot(foamNormal, sun), 0) + V.skyIrradiance * (0.7 + 0.3 * foamNormal.y);
  // Foam reflects white only where its layer is thick. A thin layer is bubbles in the water, and
  // the water between them takes the red, so it reads light blue-green and not grey.
  const dense = mix(smoothstep(0.0, 0.36, froth.thick) * (1 - 0.2 * froth.age), 0.7, streak / (streak + opacity + 1e-4));
  const filtered = mix(transmittance(THIN_PATH), vec3(1, 1, 1), dense);
  color = mix(color, (foamLight * albedo) * filtered / PI, cover * foamOn);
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
  if (V.debug == 27) {
    return plain(vec4(chord.x, select(0.0, 1.0, crossing), lift + 1000, 1));
  }
  if (V.debug == 26) {
    color = wave * ((1 - reflectance) / (O.index * O.index));
  }
  if (V.debug == 30) {
    return plain(vec4(cover, cover, cover, 1));
  }
  // V.debug 31 to 34 are the terms of the water for tools/shoreterms.py, without the air (section 24).
  if (V.debug == 31) {
    return plain(vec4(through * ((1 - reflectance) / (O.index * O.index)), 1));
  }
  if (V.debug == 32) {
    return plain(vec4(sky * reflectance, 1));
  }
  if (V.debug == 33) {
    return plain(vec4(sparkle, 1));
  }
  if (V.debug == 34) {
    return plain(vec4(path, cover, w.world.y - bedHeight(w.world.xz), 1));
  }
  // V.debug 35 is the input of tools/foamage.mjs: the opacity, the age and the amount of the foam
  // (REPORT.md section 25). The last channel marks a water pixel.
  if (V.debug == 35) {
    return plain(vec4(opacity, froth.age, max(active, residual), 7));
  }
  // V.debug 36 is the input of motion.ts (REPORT.md section 26): the opacity of the foam, the water
  // label at which the pattern is drawn (ground plus the shift of the shore waves), and in the last channel 5 for water, or 10 plus the surf weight where there is foam.
  if (V.debug == 36) {
    return plain(vec4(opacity, w.ground + surf.shift, select(5.0, 10 + surf.weight, max(active, residual) > FOAM_TRACE)));
  }
  color = aerial(color, -toEye, range);
  const edge = max(smoothstep(0.0, 0.03, path), smoothstep(0.0, 0.01, sheet));
  color = mix(straight, color, edge);
  const shown = vec4(select(display(color, V.exposure), color, V.debug > 19.5), select(1.0, range, V.debug == 29));
  return { color: shown, motion: select(vec4(0, 0, 0, 0), vec4(w.motion.x, w.motion.y, 1, 0), edge > 0.5) };
}

@fragment
export function fs(w: WaterVarying): vec4 {
  return shade(w).color;
}

@fragment
export function fsTaa(w: WaterVarying): WaterOut {
  return shade(w);
}
