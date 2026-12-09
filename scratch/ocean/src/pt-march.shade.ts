"use typeshade";

import { R } from "./pt-ref.shade.ts";
import { surfaceHeight } from "./pt-surface.shade.ts";
import { leapOver } from "./pt-map.shade.ts";
import { bedValue } from "./pt-bed.shade.ts";

const SURFACE_SLOPE: f32 = 1.5;
const BED_SLOPE: f32 = 1.2;
const MIN_STEP: f32 = 0.2;
const STEP_GROWTH: f32 = 0.002;

export class Hit {
  t: f32;
  kind: i32;
}

function surfaceValue(p: vec3): f32 {
  if (p.y > R.bound) {
    return p.y - R.bound;
  }
  if (p.y < -R.bound) {
    return p.y + R.bound;
  }
  return p.y - surfaceHeight(p.xz);
}

export function firstHit(o: vec3, d: vec3, reach: f32, fromWater: bool): Hit {
  const horizontal = length(d.xz);
  const climb = abs(d.y);
  const upward = d.y > 0;
  let tPrev = 0.0;
  let sPrev = surfaceValue(o);
  let bPrev = bedValue(o);
  if (fromWater && sPrev >= 0) {
    return { t: 0, kind: 1 };
  }
  if (!fromWater && sPrev <= 0) {
    return { t: 0, kind: 1 };
  }
  if (bPrev <= 0) {
    return { t: 0, kind: 2 };
  }
  for (let i = 0; i < 2500; i++) {
    const y = o.y + d.y * tPrev;
    const outside = abs(y) > R.bound;
    const approaching = outside && (y > 0) != upward;
    const stepInside = (0.8 * abs(sPrev)) / (climb + SURFACE_SLOPE * horizontal);
    const stepApproach = abs(sPrev) / max(climb, 1e-6) + 0.05;
    let leap = 0.0;
    if (R.useMap > 0.5 && !outside) {
      leap = leapOver(o, d, tPrev, fromWater);
    }
    const surfaceStep = max(select(select(1e9, stepApproach, approaching), stepInside, !outside), leap);
    const bedStep = (0.8 * abs(bPrev)) / (climb + BED_SLOPE * horizontal);
    const step = max(min(surfaceStep, bedStep), MIN_STEP + STEP_GROWTH * tPrev);
    const t = min(tPrev + step, reach);
    const p = o + d * t;
    const s = surfaceValue(p);
    const b = bedValue(p);
    const surfaceCrossed = select(s <= 0 && sPrev > 0, s >= 0 && sPrev < 0, fromWater);
    const bedCrossed = b <= 0 && bPrev > 0;
    if (surfaceCrossed || bedCrossed) {
      let lo = tPrev;
      let hi = t;
      for (let k = 0; k < 18; k++) {
        const mid = 0.5 * (lo + hi);
        const q = o + d * mid;
        const sm = surfaceValue(q);
        const bm = bedValue(q);
        const crossed = select(select(sm <= 0, sm >= 0, fromWater), bm <= 0, !surfaceCrossed);
        lo = select(mid, lo, crossed);
        hi = select(hi, mid, crossed);
      }
      if (surfaceCrossed) {
        return { t: hi, kind: 1 };
      }
      return { t: hi, kind: 2 };
    }
    if (t >= reach) {
      return { t: reach, kind: 0 };
    }
    tPrev = t;
    sPrev = s;
    bPrev = b;
  }
  return { t: reach, kind: 3 };
}
