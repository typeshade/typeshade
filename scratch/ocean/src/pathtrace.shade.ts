"use typeshade";

import { V, viewDir } from "./frame.shade.ts";
import { R } from "./pt-ref.shade.ts";
import { rngFor, nextUnit } from "./pt-rng.shade.ts";
import { Gather, emptyGather, radianceAlong } from "./pt-trace.shade.ts";
import { residualAt } from "./pt-surface.shade.ts";

declare const accum: storage<array<vec4>, "read_write">;
declare const probeOut: storage<array<vec4>, "read_write">;

@compute([8, 8, 1])
export function reference(gid: builtin<"global_invocation_id">): void {
  if (f32(gid.x) >= R.size.x || f32(gid.y) >= R.size.y) {
    return;
  }
  const pixel = gid.y * u32(R.size.x) + gid.x;
  const rng = rngFor(pixel, R.seed, R.frame);
  const g = emptyGather();
  for (let s: u32 = 0; s < R.spp; s++) {
    const at = vec2(f32(gid.x) + nextUnit(rng), f32(gid.y) + nextUnit(rng));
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
