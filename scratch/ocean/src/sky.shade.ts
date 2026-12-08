"use typeshade";

import { V } from "./frame.shade.ts";

export function skyRadiance(dir: vec3): vec3 {
  const sun = V.sunDir;
  const cosGamma = dot(dir, sun);
  const up = max(dir.y, 0.0);
  const zenith = vec3(0.05, 0.14, 0.42) * 1.25;
  const horizon = vec3(0.42, 0.58, 0.82) + vec3(0.18, 0.08, -0.05) * 0.15;
  const base = mix(horizon, zenith, up ** 0.4);
  const glow = (1 + cosGamma) * 0.5;
  const mie = vec3(1.0, 0.85, 0.65) * (0.25 * glow ** 24 + 1.4 * glow ** 256);
  const disc = smoothstep(0.99985, 0.99995, cosGamma) * 30;
  return base + mie + vec3(1, 0.95, 0.85) * disc;
}
