"use typeshade";

// The gated example for element-converting vector constructors (#8 A8). Before it, nothing
// the compile gate emits used the feature, so the gate's verdict said exactly as much about
// A8 as it did before A8 existed. Every constructor below is the CONVERTING form — one whole
// vector of the constructor's own size — and both stages go to a real compiler: WGSL to Tint,
// GLSL ES 3.00 to a WebGL2 context that also links the pair.
//
// It converts in both directions and at both sizes: f32→u32 and back again in the fragment
// stage (the grid cell). The pixel position and the canvas size `size` are the only inputs, so
// nothing else has to be right for the gate to reach the constructors.

declare const size: uniform<vec2>;

@fragment
export function fs(p: builtin<"position">): vec4 {
  const uv = vec2(p.x / size.x, 1 - p.y / size.y) * 0.5;
  // f32 → u32 (saturating, which is the rule this item documents) and straight back, so the
  // fragment reads the cell index of a 4×4 grid as a float again.
  const scaled = uv * 4;
  const cell = vec2u(scaled);
  const back = vec2(cell);
  const shade = (back.x + back.y) / 6;
  return vec4(shade, 1 - shade, 0.35, 1);
}
