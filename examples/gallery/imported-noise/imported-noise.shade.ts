"use typeshade";

// A shader file imports what another one exports (Rule 3.9, surface §68). `compile()` reads the
// library through its `readDocument` option, the Vite plugin and `typeshade sync` read it from
// disk, and the editor resolves the import as TypeScript does. The module holds this file's
// declarations and, of the library, `fbm` and what it calls: `noise`, `hash` and `hash32`.

import { fbm } from "./noise.shade.ts";

class Uniforms {
  time: f32;
  resolution: vec2;
}

declare const U: uniform<Uniforms>;

@fragment
export function fs(frag: builtin<"position">): vec4 {
  const uv = vec2(frag.x / U.resolution.x, 1 - frag.y / U.resolution.y);
  const aspect = U.resolution.x / U.resolution.y;
  const p = vec2(uv.x * aspect, uv.y) * 4 + vec2(U.time * 0.05, 0);
  const cover = smoothstep(0.35, 0.75, fbm(p));
  const sky = mix(vec3(0.18, 0.36, 0.7), vec3(0.55, 0.72, 0.92), uv.y);
  return vec4(mix(sky, vec3(1), cover), 1);
}
