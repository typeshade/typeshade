"use typeshade";

import { V } from "./frame.shade.ts";
import { O, fresnel } from "./optics.shade.ts";
import { R } from "./pt-ref.shade.ts";
import { rngFor, nextUnit, Rng } from "./pt-rng.shade.ts";
import { pick, absorption, extinction, samplePhase } from "./pt-medium.shade.ts";
import { surfaceAt } from "./pt-surface.shade.ts";
import { firstHit } from "./pt-march.shade.ts";

const OFFSET: f32 = 0.002;

declare const probeOut: storage<array<vec4>, "read_write">;

class Tally {
  up: f32;
  back: f32;
  absorbed: f32;
  escaped: f32;
  buried: f32;
  capped: f32;
  lost: f32;
  scatters: f32;
  firstReflected: f32;
  firstF: f32;
  seen: f32;
}

function walk(t: Tally, origin: vec3, direction: vec3, water: bool, ch: u32, rng: Rng, maxEvents: u32): void {
  let pos = origin;
  let dir = direction;
  let inWater = water;
  const c = pick(extinction(), ch);
  const a = pick(absorption(), ch);
  const n2 = O.index * O.index;
  for (let event: u32 = 0; event < maxEvents; event++) {
    const reach = select(1e5, -log(1 - nextUnit(rng)) / c, inWater && c > 1e-9);
    const hit = firstHit(pos, dir, reach, inWater);
    if (hit.kind == 3 || (hit.kind == 2)) {
      t.lost += 1;
      return;
    }
    if (!inWater) {
      if (hit.kind == 0) {
        t.escaped += 1;
        return;
      }
      pos = pos + dir * hit.t;
      const n = surfaceAt(pos.xz).normal;
      const F = fresnel(clamp(dot(-dir, n), 1e-3, 1), O.index);
      const first = t.seen < 0.5;
      t.seen = 1;
      t.firstF = select(t.firstF, F, first);
      if (nextUnit(rng) < F) {
        t.firstReflected = select(t.firstReflected, 1.0, first);
        dir = reflect(dir, n);
        pos += n * OFFSET;
      } else {
        dir = refract(dir, n, 1 / O.index);
        inWater = true;
        pos -= n * OFFSET;
      }
      continue;
    }
    if (hit.kind == 0) {
      if (hit.t >= 9e4) {
        t.buried += 1;
        return;
      }
      if (nextUnit(rng) * c < a) {
        t.absorbed += 1;
        return;
      }
      t.scatters += 1;
      pos = pos + dir * hit.t;
      dir = samplePhase(dir, ch, rng);
      continue;
    }
    pos = pos + dir * hit.t;
    const n = surfaceAt(pos.xz).normal;
    const cosI = clamp(dot(dir, n), 0, 1);
    const sin2 = n2 * (1 - cosI * cosI);
    const F = select(fresnel(sqrt(max(1 - sin2, 0)), O.index), 1.0, sin2 >= 1);
    t.up += 1;
    if (nextUnit(rng) < F) {
      t.back += 1;
      dir = reflect(dir, n);
      pos -= n * OFFSET;
    } else {
      dir = refract(dir, -n, O.index);
      inWater = false;
      pos += n * OFFSET;
    }
  }
  t.capped += 1;
}

function emptyTally(): Tally {
  return { up: 0, back: 0, absorbed: 0, escaped: 0, buried: 0, capped: 0, lost: 0, scatters: 0, firstReflected: 0, firstF: 0, seen: 0 };
}

function store(base: u32, t: Tally): void {
  probeOut[base] += vec4(t.up, t.back, t.absorbed, t.escaped);
  probeOut[base + 1] += vec4(t.buried, t.capped, t.lost, t.scatters);
  probeOut[base + 2] += vec4(t.firstReflected, t.firstF, 1, 0);
}

@compute([63, 1, 1])
export function fluxProbe(gid: builtin<"global_invocation_id">): void {
  const rng = rngFor(gid.x, R.seed, R.frame);
  const ch = gid.x % 3;
  const inside = refract(-V.sunDir, vec3(0, 1, 0), 1 / O.index);
  for (let i: u32 = 0; i < R.photons; i++) {
    const t = emptyTally();
    const at = (vec2(nextUnit(rng), nextUnit(rng)) - 0.5) * R.size.x;
    walk(t, vec3(at.x, -OFFSET, at.y), inside, true, ch, rng, 6000);
    store(gid.x * 3, t);
  }
}

@compute([63, 1, 1])
export function energyProbe(gid: builtin<"global_invocation_id">): void {
  const rng = rngFor(gid.x, R.seed, R.frame);
  const ch = gid.x % 3;
  for (let i: u32 = 0; i < R.photons; i++) {
    const t = emptyTally();
    const at = (vec2(nextUnit(rng), nextUnit(rng)) - 0.5) * R.size.x;
    walk(t, vec3(at.x, R.bound + 1, at.y), -V.sunDir, false, ch, rng, R.maxOrders);
    store(gid.x * 3, t);
  }
}
