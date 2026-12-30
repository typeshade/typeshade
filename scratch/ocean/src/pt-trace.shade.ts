"use typeshade";

import { V } from "./frame.shade.ts";
import { O, fresnel } from "./optics.shade.ts";
import { A, skyRadiance, aerial } from "./sky.shade.ts";
import { R } from "./pt-ref.shade.ts";
import { Rng, nextUnit } from "./pt-rng.shade.ts";
import { pick, extinction, phase, samplePhase, coneMixture, coneDensity, sampleCone, cosineSample } from "./pt-medium.shade.ts";
import { surfaceAt } from "./pt-surface.shade.ts";
import { bedPoint, landRadiance } from "./pt-bed.shade.ts";
import { firstHit } from "./pt-march.shade.ts";

const PI: f32 = 3.14159265358979;
const OFFSET: f32 = 0.002;
const SUN_EDGE: f32 = 1.0927792597e-5;

export class Gather {
  total: vec3;
  last: vec3;
  cut: f32;
  lost: f32;
  stuck: f32;
  byOrder: array<vec4, 8>;
}

export function emptyGather(): Gather {
  return { total: vec3(0, 0, 0), last: vec3(0, 0, 0), cut: 0, lost: 0, stuck: 0, byOrder: array<vec4, 8>(vec4(0), vec4(0), vec4(0), vec4(0), vec4(0), vec4(0), vec4(0), vec4(0)) };
}

function credit(g: Gather, orders: u32, c: vec3): void {
  g.total += c;
  g.byOrder[min(orders, 7)] += vec4(c, 0);
  if (orders == R.maxOrders) {
    g.last += c;
  }
}

function sunCoverage(dir: vec3, widen: f32): f32 {
  const s2 = dot(cross(dir, V.sunDir), cross(dir, V.sunDir)) / dot(dir, dir);
  const oneMinusCos = s2 / (1 + sqrt(max(1 - s2, 0)));
  return select(0.0, 1 - smoothstep((SUN_EDGE - 2e-6) * widen, (SUN_EDGE + 2e-6) * widen, oneMinusCos), dot(dir, V.sunDir) > 0);
}

export function widenedSunTerm(dir: vec3, factor: f32): vec3 {
  const area = factor * factor;
  return R.sunScale * (V.sunIrradiance / (A.sunSolidAngle * area)) * sunCoverage(dir, area);
}

export function sunTerm(dir: vec3): vec3 {
  return widenedSunTerm(dir, 1);
}

export function environment(dir: vec3): vec3 {
  return R.skyScale * skyRadiance(dir) + sunTerm(dir);
}

export function trace(g: Gather, origin: vec3, direction: vec3, water: bool, start: vec3, hero: u32, rng: Rng): void {
  let pos = origin;
  let dir = direction;
  let inWater = water;
  let beta = start;
  let ru = vec3(1, 1, 1);
  let orders: u32 = 0;
  let bounces = 0.0;
  const sigma = extinction();
  const cHero = pick(sigma, hero);
  const lambda = coneMixture();
  const n2 = O.index * O.index;
  let finished = false;
  for (let event = 0; event < 96; event++) {
    const reach = select(1e5, -log(1 - nextUnit(rng)) / cHero, inWater);
    const hit = firstHit(pos, dir, reach, inWater);
    if (hit.kind == 3) {
      g.lost += 1;
      finished = true;
      break;
    }
    if (!inWater) {
      if (hit.kind == 0) {
        credit(g, orders, beta * environment(dir));
        finished = true;
        break;
      }
      if (hit.kind == 2) {
        credit(g, orders, beta * landRadiance(pos + dir * hit.t));
        finished = true;
        break;
      }
      pos = pos + dir * hit.t;
      const n = surfaceAt(pos.xz).normal;
      const cosI = clamp(dot(-dir, n), 1e-3, 1);
      if (nextUnit(rng) < fresnel(cosI, O.index)) {
        dir = reflect(dir, n);
        pos += n * OFFSET;
      } else {
        dir = refract(dir, n, 1 / O.index);
        beta /= n2;
        inWater = true;
        pos -= n * OFFSET;
      }
      continue;
    }
    const survive = exp(-sigma * hit.t);
    const ratio = survive / pick(survive, hero);
    if (hit.kind == 0) {
      if (nextUnit(rng) * cHero >= pick(O.scattering, hero)) {
        finished = true;
        break;
      }
      orders += 1;
      if (orders > R.maxOrders) {
        g.cut += dot(beta, vec3(1, 1, 1)) / 3;
        finished = true;
        break;
      }
      const events = (O.scattering * ratio) / pick(O.scattering, hero);
      pos = pos + dir * hit.t;
      const useCone = nextUnit(rng) < lambda;
      const next = select(samplePhase(dir, hero, rng), sampleCone(rng), useCone);
      const p = phase(dot(dir, next));
      const mixture = (1 - lambda) * p + vec3(lambda * coneDensity(next));
      const heroMixture = pick(mixture, hero);
      beta *= (events * p) / heroMixture;
      ru *= (events * mixture) / heroMixture;
      dir = next;
    } else {
      beta *= ratio;
      ru *= ratio;
      pos = pos + dir * hit.t;
      if (hit.kind == 1) {
        const n = surfaceAt(pos.xz).normal;
        const cosI = clamp(dot(dir, n), 0, 1);
        const sin2 = n2 * (1 - cosI * cosI);
        const F = select(fresnel(sqrt(max(1 - sin2, 0)), O.index), 1.0, sin2 >= 1);
        if (nextUnit(rng) < F) {
          dir = reflect(dir, n);
          pos -= n * OFFSET;
        } else {
          dir = refract(dir, -n, O.index);
          beta *= n2;
          inWater = false;
          pos += n * OFFSET;
        }
      } else {
        bounces += 1;
        if (R.extra > 0.5 && bounces > R.extra) {
          finished = true;
          break;
        }
        const b = bedPoint(pos, true);
        const useCone = nextUnit(rng) < lambda;
        const next = select(cosineSample(b.normal, rng), sampleCone(rng), useCone);
        const cosine = dot(b.normal, next);
        if (cosine <= 0) {
          finished = true;
          break;
        }
        const pdf = (1 - lambda) * (cosine / PI) + lambda * coneDensity(next);
        beta *= (b.albedo * R.bedScale * cosine) / (PI * pdf);
        pos += b.geometric * OFFSET;
        dir = next;
      }
    }
    const m = dot(ru, vec3(1, 1, 1)) / 3;
    beta /= m;
    ru /= m;
  }
  if (!finished) {
    g.stuck += 1;
  }
}

export function radianceAlong(g: Gather, o: vec3, d: vec3, rng: Rng): void {
  const hero = u32(min(nextUnit(rng) * 3, 2.999));
  const hit = firstHit(o, d, 1e5, false);
  if (hit.kind == 3) {
    g.lost += 1;
    return;
  }
  if (hit.kind == 0) {
    credit(g, 0, environment(d));
    return;
  }
  const p = o + d * hit.t;
  const local = emptyGather();
  if (hit.kind == 2) {
    credit(local, 0, landRadiance(p));
  } else {
    const n = surfaceAt(p.xz).normal;
    const F = fresnel(clamp(dot(-d, n), 1e-3, 1), O.index);
    trace(local, p + n * OFFSET, reflect(d, n), false, vec3(F, F, F), hero, rng);
    const through = vec3((1 - F) / (O.index * O.index));
    trace(local, p - n * OFFSET, refract(d, n, 1 / O.index), true, through, hero, rng);
  }
  const add = select(vec3(0, 0, 0), aerial(vec3(0, 0, 0), d, hit.t), R.aerialOn > 0.5);
  const keep = select(vec3(1, 1, 1), aerial(vec3(1, 1, 1), d, hit.t) - add, R.aerialOn > 0.5);
  g.total += local.total * keep + add;
  g.last += local.last * keep;
  g.cut += local.cut;
  g.lost += local.lost;
  g.stuck += local.stuck;
  for (let k = 0; k < 8; k++) {
    g.byOrder[k] += vec4(local.byOrder[k].xyz * keep, 0);
  }
  g.byOrder[0] += vec4(add, 0);
}
