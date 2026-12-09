"use typeshade";

import { V, viewDir } from "./frame.shade.ts";
import { O } from "./optics.shade.ts";
import { R } from "./pt-ref.shade.ts";
import { rngFor, nextUnit } from "./pt-rng.shade.ts";
import { Gather, emptyGather, radianceAlong } from "./pt-trace.shade.ts";
import { residualAt, surfaceAt } from "./pt-surface.shade.ts";
import { firstHit } from "./pt-march.shade.ts";
import { bedHeight } from "./terrain.shade.ts";

declare const accum: storage<array<vec4>, "read_write">;
declare const probeOut: storage<array<vec4>, "read_write">;
declare const aux: storage<array<vec4>, "read_write">;

@compute([8, 8, 1])
export function reference(gid: builtin<"global_invocation_id">): void {
  const px = gid.xy + vec2u(R.tile);
  if (f32(px.x) >= R.size.x || f32(px.y) >= R.size.y) {
    return;
  }
  const pixel = px.y * u32(R.size.x) + px.x;
  const rng = rngFor(pixel, R.seed, R.frame);
  const g = emptyGather();
  for (let s: u32 = 0; s < R.spp; s++) {
    const at = vec2(f32(px.x) + nextUnit(rng), f32(px.y) + nextUnit(rng));
    radianceAlong(g, V.camera, viewDir(at), rng);
  }
  const base = pixel * 11;
  accum[base] += vec4(g.total, f32(R.spp));
  accum[base + 1] += vec4(g.last, g.cut);
  for (let k: u32 = 0; k < 8; k++) {
    accum[base + 2 + k] += g.byOrder[k];
  }
  accum[base + 10] += vec4(g.lost, g.stuck, 0, 0);
}

@compute([64, 1, 1])
export function rayProbe(gid: builtin<"global_invocation_id">): void {
  const rng = rngFor(gid.x, R.seed, R.frame);
  let sum = vec3(0, 0, 0);
  let sumSquares = vec3(0, 0, 0);
  let lost = 0.0;
  let stuck = 0.0;
  const orders = array<vec4, 8>(vec4(0), vec4(0), vec4(0), vec4(0), vec4(0), vec4(0), vec4(0), vec4(0));
  for (let s: u32 = 0; s < R.spp; s++) {
    const g = emptyGather();
    radianceAlong(g, R.origin, R.direction, rng);
    sum += g.total;
    sumSquares += g.total * g.total;
    lost += g.lost;
    stuck += g.stuck;
    for (let k = 0; k < 8; k++) {
      orders[k] += g.byOrder[k];
    }
  }
  const base = gid.x * 11;
  probeOut[base] += vec4(sum, f32(R.spp));
  probeOut[base + 1] += vec4(sumSquares, lost + stuck * 1000);
  for (let k: u32 = 0; k < 8; k++) {
    probeOut[base + 2 + k] += orders[k];
  }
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
