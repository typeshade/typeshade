"use typeshade";

import { V, viewDir } from "./frame.shade.ts";
import { O, fresnel } from "./optics.shade.ts";
import { R } from "./pt-ref.shade.ts";
import { Rng, nextUnit, rngFor } from "./pt-rng.shade.ts";
import { pick, extinction, phase, samplePhase, coneMixture, coneDensity, sampleCone, cosineSample } from "./pt-medium.shade.ts";
import { surfaceAt } from "./pt-surface.shade.ts";
import { bedPoint, landRadiance } from "./pt-bed.shade.ts";
import { March, marchBegin, marchStep } from "./pt-march.shade.ts";
import { environment, widenedSunTerm } from "./pt-trace.shade.ts";
import { seaFacet, facetWeight } from "./pt-rough.shade.ts";
import { aerial, skyRadiance } from "./sky.shade.ts";

const PI: f32 = 3.14159265358979;
const OFFSET: f32 = 0.002;
const STRIDE: u32 = 23;
const MARCHING: f32 = 1.0;
const RESOLVING: f32 = 2.0;
const COMPLETE: f32 = 3.0;
const IDLE: f32 = 5.0;
const MARCH_COST: f32 = 1.0;
const RESOLVE_COST: f32 = 6.0;
const START_COST: f32 = 2.0;

declare const ps: storage<array<vec4>, "read_write">;

export class Path {
  pos: vec3;
  dir: vec3;
  beta: vec3;
  ru: vec3;
  keep: vec3;
  add: vec3;
  pos2: vec3;
  dir2: vec3;
  beta2: vec3;
  last: vec3;
  t: f32;
  sPrev: f32;
  bPrev: f32;
  iter: f32;
  reach: f32;
  orders: f32;
  bounces: f32;
  event: f32;
  hero: f32;
  hitT: f32;
  hitKind: f32;
  cut: f32;
  lost: f32;
  stuck: f32;
  done: f32;
  seeded: f32;
  inWater: f32;
  stage: f32;
  mode: f32;
  rngLow: f32;
  rngHigh: f32;
  units: f32;
  refl: f32;
  glit: vec3;
  glitOut: vec3;
  byOrder: array<vec4, 8>;
}

function emptyPath(): Path {
  const zero = vec3(0, 0, 0);
  return {
    pos: zero, dir: zero, beta: zero, ru: zero, keep: zero, add: zero, pos2: zero, dir2: zero, beta2: zero, last: zero,
    t: 0, sPrev: 0, bPrev: 0, iter: 0, reach: 0, orders: 0, bounces: 0, event: 0, hero: 0, hitT: 0, hitKind: 0,
    cut: 0, lost: 0, stuck: 0, done: 0, seeded: 0, inWater: 0, stage: 0, mode: 0, rngLow: 0, rngHigh: 0, units: 0, refl: 0, glit: zero, glitOut: zero,
    byOrder: array<vec4, 8>(vec4(0), vec4(0), vec4(0), vec4(0), vec4(0), vec4(0), vec4(0), vec4(0)),
  };
}

export function loadPath(slot: u32): Path {
  const p = emptyPath();
  const b = slot * STRIDE;
  const a0 = ps[b];
  const a1 = ps[b + 1];
  const a2 = ps[b + 2];
  const a3 = ps[b + 3];
  const a4 = ps[b + 4];
  const a5 = ps[b + 5];
  const a6 = ps[b + 6];
  const a7 = ps[b + 7];
  const a8 = ps[b + 8];
  const a9 = ps[b + 9];
  const a10 = ps[b + 10];
  const a11 = ps[b + 11];
  const a12 = ps[b + 12];
  p.pos = a0.xyz;
  p.t = a0.w;
  p.dir = a1.xyz;
  p.sPrev = a1.w;
  p.beta = a2.xyz;
  p.bPrev = a2.w;
  p.ru = a3.xyz;
  p.iter = a3.w;
  p.keep = a4.xyz;
  p.reach = a4.w;
  p.add = a5.xyz;
  p.orders = a5.w;
  p.pos2 = a6.xyz;
  p.bounces = a6.w;
  p.dir2 = a7.xyz;
  p.event = a7.w;
  p.beta2 = a8.xyz;
  p.hero = a8.w;
  p.last = a9.xyz;
  p.cut = a9.w;
  p.lost = a10.x;
  p.stuck = a10.y;
  p.done = a10.z;
  p.seeded = a10.w;
  p.inWater = a11.x;
  p.stage = a11.y;
  p.mode = a11.z;
  p.rngLow = a11.w;
  p.rngHigh = a12.x;
  p.hitT = a12.y;
  p.hitKind = a12.z;
  p.refl = a12.w;
  const a21 = ps[b + 21];
  p.glit = a21.xyz;
  p.glitOut = ps[b + 22].xyz;
  for (let k: u32 = 0; k < 8; k++) {
    p.byOrder[k] = ps[b + 13 + k];
  }
  return p;
}

export function storePath(slot: u32, p: Path): void {
  const b = slot * STRIDE;
  ps[b] = vec4(p.pos, p.t);
  ps[b + 1] = vec4(p.dir, p.sPrev);
  ps[b + 2] = vec4(p.beta, p.bPrev);
  ps[b + 3] = vec4(p.ru, p.iter);
  ps[b + 4] = vec4(p.keep, p.reach);
  ps[b + 5] = vec4(p.add, p.orders);
  ps[b + 6] = vec4(p.pos2, p.bounces);
  ps[b + 7] = vec4(p.dir2, p.event);
  ps[b + 8] = vec4(p.beta2, p.hero);
  ps[b + 9] = vec4(p.last, p.cut);
  ps[b + 10] = vec4(p.lost, p.stuck, p.done, p.seeded);
  ps[b + 11] = vec4(p.inWater, p.stage, p.mode, p.rngLow);
  ps[b + 12] = vec4(p.rngHigh, p.hitT, p.hitKind, p.refl);
  ps[b + 21] = vec4(p.glit, 0);
  ps[b + 22] = vec4(p.glitOut, 0);
  for (let k: u32 = 0; k < 8; k++) {
    ps[b + 13 + k] = p.byOrder[k];
  }
}

export function slotDone(slot: u32): f32 {
  return ps[slot * STRIDE + 10].z;
}

export function rngOf(p: Path, slot: u32): Rng {
  if (p.seeded < 0.5) {
    return rngFor(slot, R.seed, R.frame);
  }
  return { state: u32(p.rngLow) + u32(p.rngHigh) * 65536 };
}

export function keepRng(p: Path, rng: Rng): void {
  p.rngLow = f32(rng.state & 65535);
  p.rngHigh = f32(rng.state >> 16);
  p.seeded = 1;
}

function creditTo(p: Path, c: vec3): void {
  const k = c * p.keep;
  p.byOrder[min(u32(p.orders), 7)] += vec4(k, 0);
  if (u32(p.orders) == R.maxOrders) {
    p.last += k;
  }
}

function startMarch(p: Path, rng: Rng): void {
  const water = p.inWater > 0.5;
  const draw = nextUnit(rng);
  p.reach = select(1e5, -log(1 - draw) / pick(extinction(), u32(p.hero)), water);
  const m = marchBegin(p.pos, p.dir, water);
  p.t = m.tPrev;
  p.sPrev = m.sPrev;
  p.bPrev = m.bPrev;
  p.iter = 0;
  if (m.kind >= 0) {
    p.hitT = m.t;
    p.hitKind = f32(m.kind);
    p.mode = RESOLVING;
  } else {
    p.mode = MARCHING;
  }
}

function startTrace(p: Path, origin: vec3, direction: vec3, water: bool, start: vec3, stage: f32, rng: Rng): void {
  p.pos = origin;
  p.dir = direction;
  p.inWater = select(0.0, 1.0, water);
  p.beta = start;
  p.ru = vec3(1, 1, 1);
  p.orders = 0;
  p.bounces = 0;
  p.event = 0;
  p.stage = stage;
  p.refl = select(0.0, 1.0, stage > 0.5 && stage < 1.5);
  startMarch(p, rng);
}

function completeSample(p: Path): void {
  p.byOrder[0] += vec4(p.add, 0);
  p.mode = COMPLETE;
}

function finishTrace(p: Path, finished: bool, rng: Rng): void {
  if (!finished) {
    p.stuck += 1;
  }
  if (p.stage < 1.5 && !(R.only > 0.5 && R.only < 1.5) && p.beta2.x > 0) {
    startTrace(p, p.pos2, p.dir2, true, p.beta2, 2.0, rng);
    return;
  }
  completeSample(p);
}

function nextEvent(p: Path, rng: Rng): void {
  p.event += 1;
  if (p.event >= 96) {
    finishTrace(p, false, rng);
    return;
  }
  startMarch(p, rng);
}

function beginSample(p: Path, slot: u32, rng: Rng): void {
  p.byOrder = array<vec4, 8>(vec4(0), vec4(0), vec4(0), vec4(0), vec4(0), vec4(0), vec4(0), vec4(0));
  p.last = vec3(0, 0, 0);
  p.cut = 0;
  p.refl = 0;
  p.glit = vec3(0, 0, 0);
  p.glitOut = vec3(0, 0, 0);
  p.lost = 0;
  p.stuck = 0;
  p.keep = vec3(1, 1, 1);
  p.add = vec3(0, 0, 0);
  p.stage = 0;
  p.orders = 0;
  p.bounces = 0;
  p.event = 0;
  p.inWater = 0;
  p.beta = vec3(1, 1, 1);
  p.ru = vec3(1, 1, 1);
  let origin = R.origin;
  let direction = R.direction;
  if (R.probeRay < 0.5) {
    const px = vec2(f32(slot % u32(R.size.x)), f32(slot / u32(R.size.x)));
    const at = px + vec2(nextUnit(rng), nextUnit(rng));
    origin = V.camera;
    direction = viewDir(at);
  }
  p.hero = f32(u32(min(nextUnit(rng) * 3, 2.999)));
  p.pos = origin;
  p.dir = direction;
  startMarch(p, rng);
}

// The two branches of the camera hit share one facet. A branch of weight 0 is not traced.
function splitRough(p: Path, d: vec3, hitPoint: vec3, n: vec3, rng: Rng): void {
  const f = seaFacet(n, -d, rng);
  const F = fresnel(clamp(dot(-d, f.normal), 1e-3, 1), O.index);
  const up = reflect(d, f.normal);
  const down = refract(d, f.normal, 1 / O.index);
  const mirrored = F * facetWeight(f, up, true);
  const through = ((1 - F) / (O.index * O.index)) * facetWeight(f, down, false);
  p.pos2 = hitPoint - n * OFFSET;
  p.dir2 = down;
  p.beta2 = vec3(through);
  if (mirrored > 0) {
    startTrace(p, hitPoint + n * OFFSET, up, false, vec3(mirrored), 1.0, rng);
    return;
  }
  if (through > 0 && !(R.only > 0.5 && R.only < 1.5)) {
    startTrace(p, p.pos2, down, true, p.beta2, 2.0, rng);
    return;
  }
  completeSample(p);
}

function resolveCamera(p: Path, rng: Rng): void {
  const kind = i32(p.hitKind);
  if (kind == 3) {
    p.lost += 1;
    p.mode = COMPLETE;
    return;
  }
  const d = p.dir;
  if (kind == 0) {
    creditTo(p, environment(d));
    p.mode = COMPLETE;
    return;
  }
  const hitPoint = p.pos + d * p.hitT;
  const add = select(vec3(0, 0, 0), aerial(vec3(0, 0, 0), d, p.hitT), R.aerialOn > 0.5);
  p.add = add;
  p.keep = select(vec3(1, 1, 1), aerial(vec3(1, 1, 1), d, p.hitT) - add, R.aerialOn > 0.5);
  if (kind == 2) {
    creditTo(p, landRadiance(hitPoint));
    completeSample(p);
    return;
  }
  const n = surfaceAt(hitPoint.xz).normal;
  if (R.rough > 0.5) {
    splitRough(p, d, hitPoint, n, rng);
    return;
  }
  const F = fresnel(clamp(dot(-d, n), 1e-3, 1), O.index);
  p.pos2 = hitPoint - n * OFFSET;
  p.dir2 = refract(d, n, 1 / O.index);
  p.beta2 = vec3((1 - F) / (O.index * O.index));
  startTrace(p, hitPoint + n * OFFSET, reflect(d, n), false, vec3(F, F, F), 1.0, rng);
}

function roughFromAbove(p: Path, n: vec3, rng: Rng): void {
  const f = seaFacet(n, -p.dir, rng);
  const F = fresnel(clamp(dot(-p.dir, f.normal), 1e-3, 1), O.index);
  let weight = 0.0;
  if (nextUnit(rng) < F) {
    p.dir = reflect(p.dir, f.normal);
    weight = facetWeight(f, p.dir, true);
    p.pos += n * OFFSET;
    p.refl = 1;
  } else {
    p.dir = refract(p.dir, f.normal, 1 / O.index);
    weight = facetWeight(f, p.dir, false);
    p.beta /= O.index * O.index;
    p.inWater = 1;
    p.pos -= n * OFFSET;
  }
  p.beta *= weight;
  if (weight <= 0) {
    finishTrace(p, true, rng);
    return;
  }
  nextEvent(p, rng);
}

function resolveAir(p: Path, kind: i32, rng: Rng): void {
  if (kind == 0) {
    const reflectedWiden = select(1.0, max(R.sunWidenR, 1), R.rough > 0.5);
    const widen = select(max(R.sunWiden, 1), reflectedWiden, p.refl > 0.5);
    const sun = widenedSunTerm(p.dir, widen);
    creditTo(p, p.beta * (R.skyScale * skyRadiance(p.dir) + sun));
    const disc = p.beta * sun * p.keep;
    if (p.refl > 0.5) {
      p.glit += disc;
    } else {
      p.glitOut += disc;
    }
    finishTrace(p, true, rng);
    return;
  }
  if (kind == 2) {
    creditTo(p, p.beta * landRadiance(p.pos + p.dir * p.hitT));
    finishTrace(p, true, rng);
    return;
  }
  const n2 = O.index * O.index;
  p.pos = p.pos + p.dir * p.hitT;
  const n = surfaceAt(p.pos.xz).normal;
  if (R.rough > 0.5) {
    roughFromAbove(p, n, rng);
    return;
  }
  const cosI = clamp(dot(-p.dir, n), 1e-3, 1);
  if (nextUnit(rng) < fresnel(cosI, O.index)) {
    p.dir = reflect(p.dir, n);
    p.pos += n * OFFSET;
    p.refl = 1;
  } else {
    p.dir = refract(p.dir, n, 1 / O.index);
    p.beta /= n2;
    p.inWater = 1;
    p.pos -= n * OFFSET;
  }
  nextEvent(p, rng);
}

function normalizeWeights(p: Path): void {
  const m = dot(p.ru, vec3(1, 1, 1)) / 3;
  p.beta /= m;
  p.ru /= m;
}

function scatterEvent(p: Path, rng: Rng): void {
  const sigma = extinction();
  const hero = u32(p.hero);
  const survive = exp(-sigma * p.hitT);
  const ratio = survive / pick(survive, hero);
  if (nextUnit(rng) * pick(sigma, hero) >= pick(O.scattering, hero)) {
    finishTrace(p, true, rng);
    return;
  }
  p.orders += 1;
  if (u32(p.orders) > R.maxOrders) {
    p.cut += dot(p.beta, vec3(1, 1, 1)) / 3;
    finishTrace(p, true, rng);
    return;
  }
  const lambda = coneMixture();
  const events = (O.scattering * ratio) / pick(O.scattering, hero);
  p.pos = p.pos + p.dir * p.hitT;
  const useCone = nextUnit(rng) < lambda;
  const next = select(samplePhase(p.dir, hero, rng), sampleCone(rng), useCone);
  const ph = phase(dot(p.dir, next));
  const mixture = (1 - lambda) * ph + vec3(lambda * coneDensity(next));
  const heroMixture = pick(mixture, hero);
  p.beta *= (events * ph) / heroMixture;
  p.ru *= (events * mixture) / heroMixture;
  p.dir = next;
  normalizeWeights(p);
  nextEvent(p, rng);
}

function roughFromBelow(p: Path, n: vec3, rng: Rng): void {
  const n2 = O.index * O.index;
  const f = seaFacet(-n, -p.dir, rng);
  const cosI = clamp(dot(-p.dir, f.normal), 0, 1);
  const sin2 = n2 * (1 - cosI * cosI);
  const F = select(fresnel(sqrt(max(1 - sin2, 0)), O.index), 1.0, sin2 >= 1);
  let weight = 0.0;
  if (nextUnit(rng) < F) {
    p.dir = reflect(p.dir, f.normal);
    weight = facetWeight(f, p.dir, true);
    p.pos -= n * OFFSET;
  } else {
    p.dir = refract(p.dir, f.normal, O.index);
    weight = facetWeight(f, p.dir, false);
    p.beta *= n2;
    p.inWater = 0;
    p.refl = 0;
    p.pos += n * OFFSET;
  }
  p.beta *= weight;
  if (weight <= 0) {
    finishTrace(p, true, rng);
    return;
  }
  normalizeWeights(p);
  nextEvent(p, rng);
}

function surfaceFromBelow(p: Path, rng: Rng): void {
  const n2 = O.index * O.index;
  const n = surfaceAt(p.pos.xz).normal;
  if (R.rough > 0.5) {
    roughFromBelow(p, n, rng);
    return;
  }
  const cosI = clamp(dot(p.dir, n), 0, 1);
  const sin2 = n2 * (1 - cosI * cosI);
  const F = select(fresnel(sqrt(max(1 - sin2, 0)), O.index), 1.0, sin2 >= 1);
  if (nextUnit(rng) < F) {
    p.dir = reflect(p.dir, n);
    p.pos -= n * OFFSET;
  } else {
    p.dir = refract(p.dir, -n, O.index);
    p.beta *= n2;
    p.inWater = 0;
    p.refl = 0;
    p.pos += n * OFFSET;
  }
  normalizeWeights(p);
  nextEvent(p, rng);
}

function bedBounce(p: Path, rng: Rng): void {
  p.bounces += 1;
  if (R.extra > 0.5 && p.bounces > R.extra) {
    finishTrace(p, true, rng);
    return;
  }
  const lambda = coneMixture();
  const b = bedPoint(p.pos, true);
  const useCone = nextUnit(rng) < lambda;
  const next = select(cosineSample(b.normal, rng), sampleCone(rng), useCone);
  const cosine = dot(b.normal, next);
  if (cosine <= 0) {
    finishTrace(p, true, rng);
    return;
  }
  const pdf = (1 - lambda) * (cosine / PI) + lambda * coneDensity(next);
  p.beta *= (b.albedo * R.bedScale * cosine) / (PI * pdf);
  p.pos += b.geometric * OFFSET;
  p.dir = next;
  normalizeWeights(p);
  nextEvent(p, rng);
}

function resolveWater(p: Path, kind: i32, rng: Rng): void {
  if (kind == 0) {
    scatterEvent(p, rng);
    return;
  }
  const sigma = extinction();
  const hero = u32(p.hero);
  const survive = exp(-sigma * p.hitT);
  const ratio = survive / pick(survive, hero);
  p.beta *= ratio;
  p.ru *= ratio;
  p.pos = p.pos + p.dir * p.hitT;
  if (kind == 1) {
    surfaceFromBelow(p, rng);
    return;
  }
  bedBounce(p, rng);
}

function resolve(p: Path, rng: Rng): void {
  if (p.stage < 0.5) {
    resolveCamera(p, rng);
    return;
  }
  const kind = i32(p.hitKind);
  if (kind == 3) {
    p.lost += 1;
    finishTrace(p, true, rng);
    return;
  }
  if (p.inWater < 0.5) {
    resolveAir(p, kind, rng);
    return;
  }
  resolveWater(p, kind, rng);
}

export function advance(p: Path, slot: u32, rng: Rng): void {
  for (let guard = 0; guard < 262144; guard++) {
    if (p.units >= R.budget || p.mode > 2.5) {
      break;
    }
    if (p.mode < 0.5) {
      beginSample(p, slot, rng);
      p.units += START_COST;
    } else if (p.mode < 1.5) {
      const water = p.inWater > 0.5;
      const m: March = { tPrev: p.t, sPrev: p.sPrev, bPrev: p.bPrev, iter: p.iter, t: 0, kind: -1 };
      marchStep(p.pos, p.dir, p.reach, water, m);
      p.t = m.tPrev;
      p.sPrev = m.sPrev;
      p.bPrev = m.bPrev;
      p.iter = m.iter;
      if (m.kind >= 0) {
        p.hitT = m.t;
        p.hitKind = f32(m.kind);
        p.mode = RESOLVING;
      }
      p.units += MARCH_COST;
    } else {
      resolve(p, rng);
      p.units += RESOLVE_COST;
    }
  }
}

export function sampleFinished(p: Path): bool {
  return p.mode > 2.5 && p.mode < 3.5;
}

export function afterSample(p: Path): void {
  p.done += 1;
  p.mode = select(0.0, IDLE, f32(p.done) >= f32(R.target));
}
