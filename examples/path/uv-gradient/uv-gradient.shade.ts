"use typeshade";

// Step 2. A uniform carries the canvas size, and the position builtin gives each pixel a coordinate from 0 to 1.
declare const size: uniform<vec2>;

@fragment
export function fs(p: builtin<"position">): vec4 {
  const uv = p.xy / size;
  return vec4(uv.x, uv.y, 0.5, 1.0);
}
