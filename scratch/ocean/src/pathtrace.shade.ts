"use typeshade";

import { V, viewDir } from "./frame.shade.ts";
import { O } from "./optics.shade.ts";
import { R } from "./pt-ref.shade.ts";
import { rngFor, nextUnit } from "./pt-rng.shade.ts";
import { loadPath, storePath, rngOf, keepRng, advance, sampleFinished, afterSample, slotDone } from "./pt-wave.shade.ts";
import { residualAt, surfaceAt } from "./pt-surface.shade.ts";
import { firstHit } from "./pt-march.shade.ts";
import { seaFacet } from "./pt-rough.shade.ts";
import { bedHeight } from "./terrain.shade.ts";

declare const accum: storage<array<vec4>, "read_write">;
declare const progress: storage<array<vec4>, "read_write">;
declare const probeOut: storage<array<vec4>, "read_write">;
declare const aux: storage<array<vec4>, "read_write">;

@compute([64, 1, 1])
export function advancePixels(gid: builtin<"global_invocation_id">): void {
  if (gid.x >= R.slots) {
    return;
  }
  const p = loadPath(gid.x);
  const rng = rngOf(p, gid.x);
  for (let g = 0; g < 16; g++) {
    advance(p, gid.x, rng);
    if (!sampleFinished(p)) {
      break;
    }
    const base = gid.x * 13;
    let total = vec3(0, 0, 0);
    for (let k: u32 = 0; k < 8; k++) {
      total += p.byOrder[k].xyz;
      accum[base + 2 + k] += vec4(p.byOrder[k].xyz, 0);
    }
    accum[base] += vec4(total, 1);
    accum[base + 1] += vec4(p.last, p.cut);
    accum[base + 10] += vec4(p.lost, p.stuck, 0, 0);
    accum[base + 11] += vec4(p.glit, 0);
    accum[base + 12] += vec4(p.glitOut, 0);
    afterSample(p);
  }
  keepRng(p, rng);
  storePath(gid.x, p);
}

@compute([64, 1, 1])
export function advanceProbe(gid: builtin<"global_invocation_id">): void {
  if (gid.x >= R.slots) {
    return;
  }
  const p = loadPath(gid.x);
  const rng = rngOf(p, gid.x);
  for (let g = 0; g < 16; g++) {
    advance(p, gid.x, rng);
    if (!sampleFinished(p)) {
      break;
    }
    const base = gid.x * 11;
    let total = vec3(0, 0, 0);
    for (let k: u32 = 0; k < 8; k++) {
      total += p.byOrder[k].xyz;
      probeOut[base + 2 + k] += vec4(p.byOrder[k].xyz, 0);
    }
    probeOut[base] += vec4(total, 1);
    probeOut[base + 1] += vec4(total * total, p.lost + p.stuck * 1000);
    afterSample(p);
  }
  keepRng(p, rng);
  storePath(gid.x, p);
}

@compute([256, 1, 1])
export function tally(gid: builtin<"global_invocation_id">): void {
  let lowest = 1e30;
  let sum = 0.0;
  for (let s: u32 = gid.x; s < R.slots; s += 256) {
    const d = slotDone(s);
    lowest = min(lowest, d);
    sum += d;
  }
  progress[gid.x] = vec4(lowest, sum, 0, 0);
}

@compute([64, 1, 1])
export function inverseProbe(gid: builtin<"global_invocation_id">): void {
  const rng = rngFor(gid.x, R.seed, 7);
  let worst = 0.0;
  let sum = 0.0;
  for (let s: u32 = 0; s < R.spp; s++) {
    const x = (vec2(nextUnit(rng), nextUnit(rng)) - 0.5) * R.size.x;
    const r = residualAt(x);
    worst = max(worst, r);
    sum += r;
  }
  probeOut[gid.x] = vec4(worst, sum, f32(R.spp), 0);
}

// Moments of the sampled facet slopes for the view direction R.direction, given in the frame
// (along, across, normal) of a level surface. tools/roughcheck.ts holds the expected values.
@compute([64, 1, 1])
export function roughProbe(gid: builtin<"global_invocation_id">): void {
  const rng = rngFor(gid.x, R.seed, R.frame);
  const wind = vec3(cos(V.windAngle), 0, sin(V.windAngle));
  const side = vec3(0, 1, 0);
  const across = cross(side, wind);
  const view = wind * R.direction.x + across * R.direction.y + side * R.direction.z;
  let sum = vec4(0);
  let lambda = 0.0;
  for (let s: u32 = 0; s < R.spp; s++) {
    const f = seaFacet(side, view, rng);
    const a = -dot(f.normal, wind) / f.normal.y;
    const b = -dot(f.normal, across) / f.normal.y;
    sum += vec4(a, b, a * a, b * b);
    lambda = f.lambda;
  }
  probeOut[gid.x * 2] += sum / f32(R.spp);
  probeOut[gid.x * 2 + 1] += vec4(lambda, 1, 0, 0);
}

@compute([8, 8, 1])
export function auxProbe(gid: builtin<"global_invocation_id">): void {
  const px = gid.xy + vec2u(R.tile);
  if (f32(px.x) >= R.size.x || f32(px.y) >= R.size.y) {
    return;
  }
  const base = (px.y * u32(R.size.x) + px.x) * 2;
  const d = viewDir(vec2(f32(px.x) + 0.5, f32(px.y) + 0.5));
  const hit = firstHit(V.camera, d, 1e5, false);
  let refractedKind = -1.0;
  let path = 0.0;
  let down = 0.0;
  let surfaceY = 0.0;
  let bedY = 0.0;
  if (hit.kind == 1) {
    const p = V.camera + d * hit.t;
    const n = surfaceAt(p.xz).normal;
    const inside = refract(d, n, 1 / O.index);
    const under = firstHit(p - n * 0.002, inside, R.extra, true);
    refractedKind = f32(under.kind);
    path = under.t;
    down = inside.y;
    surfaceY = p.y;
    bedY = bedHeight(p.xz);
  }
  aux[base] = vec4(f32(hit.kind), hit.t, refractedKind, path);
  aux[base + 1] = vec4(surfaceY, bedY, down, 0);
}
