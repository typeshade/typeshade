"use typeshade";

import { R } from "./pt-ref.shade.ts";
import { Q } from "./pt-map.shade.ts";
import { cascadeSurface } from "./pt-surface.shade.ts";
import { rngFor, nextUnit } from "./pt-rng.shade.ts";

class Step {
  level: u32;
}

declare const B: uniform<Step>;
declare const mapOut: storage<array<vec4>, "read_write">;
declare const pyrOut: storage<array<vec2>, "read_write">;
declare const probeOut: storage<array<vec4>, "read_write">;

@compute([8, 8, 1])
export function mapBake(gid: builtin<"global_invocation_id">): void {
  const px = gid.xy + vec2u(R.tile);
  if (px.x >= Q.size || px.y >= Q.size) {
    return;
  }
  const x = Q.origin + (vec2(f32(px.x), f32(px.y)) + 0.5) * Q.texel;
  const s = cascadeSurface(x);
  const slopes = -s.normal.xz / s.normal.y;
  mapOut[px.y * Q.size + px.x] = vec4(s.height, slopes.x, slopes.y, 0);
}

@compute([8, 8, 1])
export function pyramidLevel(gid: builtin<"global_invocation_id">): void {
  const cells = Q.size >> B.level;
  const px = gid.xy + vec2u(R.tile);
  if (px.x >= cells || px.y >= cells) {
    return;
  }
  const last: u32 = Q.size - 1;
  const span: u32 = Q.size / cells;
  const x0: u32 = max(px.x * span, 1) - 1;
  const x1: u32 = min((px.x + 1) * span, last);
  const y0: u32 = max(px.y * span, 1) - 1;
  const y1: u32 = min((px.y + 1) * span, last);
  let lo: f32 = 1e30;
  let hi: f32 = -1e30;
  for (let dy: u32 = 0; dy < span + 2; dy++) {
    const y = y0 + dy;
    if (y > y1) {
      break;
    }
    for (let dx: u32 = 0; dx < span + 2; dx++) {
      const x = x0 + dx;
      if (x > x1) {
        break;
      }
      const h = mapOut[y * Q.size + x].x;
      lo = min(lo, h);
      hi = max(hi, h);
    }
  }
  const width = Q.size - (Q.size >> Q.levels);
  const offset = Q.size - (Q.size >> (B.level - 1));
  pyrOut[px.y * width + offset + px.x] = vec2(lo, hi);
}

function bufferSample(x: vec2): vec4 {
  const u = (x - Q.origin) / Q.texel - 0.5;
  const f = floor(u);
  const w = u - f;
  const i = u32(f.x);
  const j = u32(f.y);
  const a = mapOut[j * Q.size + i];
  const b = mapOut[j * Q.size + i + 1];
  const c = mapOut[(j + 1) * Q.size + i];
  const d = mapOut[(j + 1) * Q.size + i + 1];
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}

@compute([64, 1, 1])
export function mapProbe(gid: builtin<"global_invocation_id">): void {
  const rng = rngFor(gid.x, R.seed, R.frame);
  let maxHeight = 0.0;
  let sumHeight = 0.0;
  let maxNormal = 0.0;
  let sumNormal = 0.0;
  for (let s: u32 = 0; s < R.spp; s++) {
    const x = Q.origin + (vec2(nextUnit(rng), nextUnit(rng)) * (f32(Q.size) - 4) + 2) * Q.texel;
    const exact = cascadeSurface(x);
    const m = bufferSample(x);
    const n = normalize(vec3(-m.y, 1, -m.z));
    const dh = abs(exact.height - m.x);
    const dn = length(exact.normal - n);
    maxHeight = max(maxHeight, dh);
    sumHeight += dh;
    maxNormal = max(maxNormal, dn);
    sumNormal += dn;
  }
  probeOut[gid.x] = vec4(maxHeight, sumHeight, maxNormal, sumNormal);
}
