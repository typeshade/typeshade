"use typeshade";

// Boolean vectors (roadmap 0.2 item 7, §27): a comparison of two vectors is componentwise and
// yields a vector of bools, which `select` takes per component and `any`/`all` reduce. The
// mask below picks a colour per channel from two palettes wherever the screen point is past
// the middle on that axis, and `all`/`any` of it choose the corner tint. WGSL spells the
// comparison as an operator and GLSL ES 3.00 as `lessThan(a, b)` with `mix(f, t, mask)` for the
// pick; both go through the compile gate, so the two spellings agree about the picture.

declare const size: uniform<vec2>;

@fragment
export function fs(p: builtin<"position">): vec4 {
  const uv = vec2(p.x / size.x, 1 - p.y / size.y);
  const past = uv > vec2(0.5, 0.5);
  const cool = vec3(0.1, 0.3, 0.8);
  const warm = vec3(0.9, 0.5, 0.1);
  // Per channel: x past the middle picks red and green, y past it picks blue. Built with the
  // constructor from scalar comparisons, since the editor types `past` as one boolean and
  // cannot follow `past.x`; the compiler takes either spelling.
  const mask = vec3b(uv.x > 0.5, uv.x > 0.5, uv.y > 0.5);
  let color = select(cool, warm, mask);
  if (all(past)) {
    color = color * 1.2;
  } else if (!any(past)) {
    color = color * 0.6;
  }
  return vec4(color, 1);
}
